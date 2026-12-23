/*
 * ============================================================================
 * HOME SECURITY SYSTEM — HOME INTRUSION DETECTION SYSTEM (IDS)
 * Hardware: Arduino UNO + IR Obstacle Sensor + Active Buzzer + Red/Green LEDs
 * Author: Vigneshwaran J
 *
 * WIRING CONFIGURATION:
 *   - IR Sensor OUT        -> Digital Pin D2
 *   - IR Sensor VCC        -> 5V
 *   - IR Sensor GND        -> GND
 *   - Active Buzzer (+)    -> Digital Pin D8  (Use NPN transistor driver if >20mA)
 *   - Active Buzzer (-)    -> GND
 *   - Red LED Anode (+)    -> Digital Pin D9  via 220Ω or 330Ω resistor
 *   - Green LED Anode (+)  -> Digital Pin D10 via 220Ω or 330Ω resistor
 *   - LED Cathodes (-)     -> GND
 *
 * STANDARDIZED SERIAL PROTOCOL (9600 baud, newline-delimited):
 *   Arduino -> Website:
 *     IDS_READY
 *     SYSTEM_SECURE
 *     INTRUSION_DETECTED
 *     ARMED
 *     DISARMED
 *     ERR_UNKNOWN_CMD
 *
 *   Website -> Arduino:
 *     ARM
 *     DISARM
 *     STATUS
 * ============================================================================
 */

// ----------------------------------------------------------------------------
// PIN DEFINITIONS
// ----------------------------------------------------------------------------
const uint8_t PIN_IR_SENSOR = 2;   // IR Sensor OUT
const uint8_t PIN_BUZZER    = 8;   // Active Buzzer (+)
const uint8_t PIN_RED_LED   = 9;   // Red LED (+) via 220-330 ohm resistor
const uint8_t PIN_GREEN_LED = 10;  // Green LED (+) via 220-330 ohm resistor

// ----------------------------------------------------------------------------
// CONFIGURABLE SENSOR POLARITY & DEBOUNCE FILTERING
// ----------------------------------------------------------------------------
// Set to true if your IR module outputs LOW (0V) when an object is detected.
// Set to false if your IR module outputs HIGH (5V) when an object is detected.
const bool IR_ACTIVE_LOW = true;

// Stability filter window in milliseconds to prevent noisy/flickering triggers.
const unsigned long DEBOUNCE_MS = 80;

// ----------------------------------------------------------------------------
// SYSTEM STATE VARIABLES
// ----------------------------------------------------------------------------
bool isArmed = true;                 // Arduino operates independently at boot
bool lastRawDetected = false;
bool stableDetected = false;
bool hasReportedInitialState = false;
bool lastReportedDetected = false;
unsigned long lastDebounceChangeMs = 0;

// Non-blocking serial command buffer
char cmdBuffer[32];
uint8_t cmdIndex = 0;

// ----------------------------------------------------------------------------
// HELPER FUNCTIONS
// ----------------------------------------------------------------------------
bool readRawIntrusion() {
  int rawValue = digitalRead(PIN_IR_SENSOR);
  return IR_ACTIVE_LOW ? (rawValue == LOW) : (rawValue == HIGH);
}

void applyHardwareOutputs() {
  if (!isArmed) {
    // Disarmed: turn buzzer and warning LEDs OFF
    digitalWrite(PIN_BUZZER, LOW);
    digitalWrite(PIN_RED_LED, LOW);
    digitalWrite(PIN_GREEN_LED, LOW);
    return;
  }

  if (stableDetected) {
    // Intrusion condition: Object detected
    digitalWrite(PIN_GREEN_LED, LOW);
    digitalWrite(PIN_RED_LED, HIGH);
    digitalWrite(PIN_BUZZER, HIGH);
  } else {
    // Normal condition: No intrusion
    digitalWrite(PIN_GREEN_LED, HIGH);
    digitalWrite(PIN_RED_LED, LOW);
    digitalWrite(PIN_BUZZER, LOW);
  }
}

void sendSecurityState() {
  if (!isArmed) {
    Serial.println("DISARMED");
    Serial.flush();
    return;
  }

  if (stableDetected) {
    Serial.println("INTRUSION_DETECTED");
  } else {
    Serial.println("SYSTEM_SECURE");
  }
  Serial.flush();
}

void processCommand(char *rawCmd) {
  String cmd = String(rawCmd);
  cmd.trim();
  cmd.toUpperCase();

  if (cmd.length() == 0) {
    return;
  }

  if (cmd == "ARM") {
    isArmed = true;
    stableDetected = readRawIntrusion();
    lastRawDetected = stableDetected;
    lastDebounceChangeMs = millis();
    applyHardwareOutputs();

    Serial.println("ARMED");
    Serial.flush();
    sendSecurityState();
    lastReportedDetected = stableDetected;
    hasReportedInitialState = true;
  }
  else if (cmd == "DISARM") {
    isArmed = false;
    applyHardwareOutputs();

    Serial.println("DISARMED");
    Serial.flush();
    hasReportedInitialState = false;
  }
  else if (cmd == "STATUS") {
    if (isArmed) {
      sendSecurityState();
      Serial.println("ARMED");
      Serial.flush();
    } else {
      Serial.println("DISARMED");
      Serial.flush();
    }
  }
  else {
    Serial.println("ERR_UNKNOWN_CMD");
    Serial.flush();
  }
}

void pollSerialCommands() {
  while (Serial.available() > 0) {
    char ch = (char)Serial.read();

    if (ch == '\r') {
      continue;
    }

    if (ch == '\n') {
      cmdBuffer[cmdIndex] = '\0';
      processCommand(cmdBuffer);
      cmdIndex = 0;
    } else if (cmdIndex < sizeof(cmdBuffer) - 1) {
      cmdBuffer[cmdIndex++] = ch;
    }
  }
}

// ----------------------------------------------------------------------------
// SETUP
// ----------------------------------------------------------------------------
void setup() {
  pinMode(PIN_IR_SENSOR, INPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_RED_LED, OUTPUT);
  pinMode(PIN_GREEN_LED, OUTPUT);

  digitalWrite(PIN_BUZZER, LOW);
  digitalWrite(PIN_RED_LED, LOW);
  digitalWrite(PIN_GREEN_LED, LOW);

  Serial.begin(9600);
  delay(400);

  // Baseline sensor read
  stableDetected = readRawIntrusion();
  lastRawDetected = stableDetected;
  lastDebounceChangeMs = millis();

  applyHardwareOutputs();

  // Standardized startup sequence
  Serial.println("IDS_READY");
  Serial.flush();
  sendSecurityState();
  lastReportedDetected = stableDetected;
  hasReportedInitialState = true;
}

// ----------------------------------------------------------------------------
// MAIN LOOP
// ----------------------------------------------------------------------------
void loop() {
  // 1. Handle incoming commands (ARM, DISARM, STATUS)
  pollSerialCommands();

  // 2. Continuously monitor IR sensor with debounce filtering
  bool rawNow = readRawIntrusion();
  if (rawNow != lastRawDetected) {
    lastDebounceChangeMs = millis();
    lastRawDetected = rawNow;
  }

  if ((millis() - lastDebounceChangeMs) >= DEBOUNCE_MS) {
    if (rawNow != stableDetected) {
      stableDetected = rawNow;
      applyHardwareOutputs();

      // Emit state message only when sensor state actually changes
      if (isArmed && (!hasReportedInitialState || stableDetected != lastReportedDetected)) {
        sendSecurityState();
        lastReportedDetected = stableDetected;
        hasReportedInitialState = true;
      }
    }
  }
}
