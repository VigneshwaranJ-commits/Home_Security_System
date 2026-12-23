/* ============================================================================
 * IDS MONITORING DASHBOARD CONTROLLER
 * Binds ArduinoSerialManager events to real hardware monitoring cards,
 * separated USB / Initialization / Monitoring states, command acks,
 * event history (localStorage + optional PHP/MySQL), statistics,
 * webcam MediaRecorder, and PHP Telegram alert endpoint.
 * ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'hss_ids_events_v1';
  const USB_STATES = window.ARDUINO_USB_STATES || {
    DISCONNECTED: 'DISCONNECTED',
    CONNECTED: 'CONNECTED',
    ERROR: 'COMMUNICATION ERROR',
  };

  // --------------------------------------------------------------------------
  // DOM REFERENCES
  // --------------------------------------------------------------------------
  const els = {
    compatBanner: document.getElementById('serial-compat-banner'),
    headerConnPill: document.getElementById('header-conn-pill'),
    headerConnText: document.getElementById('header-conn-text'),
    connStateBadge: document.getElementById('conn-state-badge'),
    btnConnect: document.getElementById('btn-connect-arduino'),
    btnDisconnect: document.getElementById('btn-disconnect-arduino'),
    connErrorBox: document.getElementById('conn-error-box'),

    valUsbStatus: document.getElementById('val-usb-status'),
    valInitStatus: document.getElementById('val-init-status'),
    valMonitoringStatus: document.getElementById('val-monitoring-status'),
    valBaudRate: document.getElementById('val-baud-rate'),
    valLastComm: document.getElementById('val-last-comm'),
    valLastMsg: document.getElementById('val-last-msg'),
    serialStreamLog: document.getElementById('serial-stream-log'),

    securityCard: document.getElementById('section-security-status'),
    operatingModeBadge: document.getElementById('operating-mode-badge'),
    securityKicker: document.getElementById('security-kicker'),
    securityMainState: document.getElementById('security-main-state'),
    securityStateDesc: document.getElementById('security-state-desc'),

    btnArm: document.getElementById('btn-arm-system'),
    btnDisarm: document.getElementById('btn-disarm-system'),
    btnStatus: document.getElementById('btn-check-status'),
    cmdPendingTag: document.getElementById('cmd-pending-tag'),
    ctrlFeedbackMsg: document.getElementById('ctrl-feedback-msg'),

    dotIr: document.getElementById('dot-ir'),
    valIr: document.getElementById('val-ir-sensor'),
    noteIr: document.getElementById('note-ir-sensor'),

    dotBuzzer: document.getElementById('dot-buzzer'),
    valBuzzer: document.getElementById('val-buzzer'),
    noteBuzzer: document.getElementById('note-buzzer'),

    dotRedLed: document.getElementById('dot-red-led'),
    valRedLed: document.getElementById('val-red-led'),
    noteRedLed: document.getElementById('note-red-led'),

    dotGreenLed: document.getElementById('dot-green-led'),
    valGreenLed: document.getElementById('val-green-led'),
    noteGreenLed: document.getElementById('note-green-led'),

    storagePill: document.getElementById('storage-status-pill'),
    statTotalIntrusions: document.getElementById('stat-total-intrusions'),
    statTotalSecure: document.getElementById('stat-total-secure'),
    statCurrentStatus: document.getElementById('stat-current-status'),
    statArduinoConn: document.getElementById('stat-arduino-conn'),
    statLastIntrusion: document.getElementById('stat-last-intrusion'),

    searchInput: document.getElementById('event-search-input'),
    btnExportCsv: document.getElementById('btn-export-csv'),
    btnClearHistory: document.getElementById('btn-clear-history'),
    eventsTableBody: document.getElementById('events-table-body'),

    dbgConnStatus: document.getElementById('dbg-conn-status'),
    dbgLastMsg: document.getElementById('dbg-last-msg'),
    dbgLastTime: document.getElementById('dbg-last-time'),
    dbgLastError: document.getElementById('dbg-last-error'),
    dbgLogStream: document.getElementById('dbg-log-stream'),
    btnClearDebug: document.getElementById('btn-clear-debug'),

    camStatusChip: document.getElementById('cam-status-chip'),
    camRecordingBadge: document.getElementById('cam-recording-badge'),
    webcamPreview: document.getElementById('webcam-preview'),
    camPlaceholder: document.getElementById('cam-placeholder'),
    btnStartCam: document.getElementById('btn-start-camera'),
    btnStopCam: document.getElementById('btn-stop-camera'),
    btnTestCam: document.getElementById('btn-test-camera'),
    chkAutoRecord: document.getElementById('chk-auto-record'),
    camRecStatus: document.getElementById('cam-recording-status'),

    tgConfigChip: document.getElementById('tg-config-chip'),
    tgConnStatus: document.getElementById('tg-conn-status'),
    tgCamStatus: document.getElementById('tg-cam-status'),
    tgRecStatus: document.getElementById('tg-rec-status'),
    tgLastIntrusionDt: document.getElementById('tg-last-intrusion-dt'),
    tgLastNotifyStatus: document.getElementById('tg-last-notify-status'),
    tgLastUploadStatus: document.getElementById('tg-last-upload-status'),
    chkTelegramAlerts: document.getElementById('chk-telegram-alerts'),
    tgStatusLog: document.getElementById('tg-status-log'),
    btnTestTelegram: document.getElementById('btn-test-telegram'),
    btnCheckTelegram: document.getElementById('btn-check-telegram'),
  };

  // --------------------------------------------------------------------------
  // DASHBOARD STATE
  // --------------------------------------------------------------------------
  const state = {
    usbConnection: USB_STATES.DISCONNECTED,
    arduinoInit: 'NOT INITIALIZED', // NOT INITIALIZED | INITIALIZING | IDS_READY
    monitoringStatus: 'OFFLINE', // OFFLINE | INITIALIZING | MONITORING ACTIVE | DISARMED | COMMUNICATION ERROR
    operatingMode: 'OFFLINE', // OFFLINE | ARMED | DISARMED
    securityStatus: 'UNCONFIRMED', // UNCONFIRMED | MONITORING ACTIVE | SYSTEM SECURE | INTRUSION DETECTED | DISARMED
    sensorStatus: 'UNCONFIRMED',
    buzzerStatus: 'UNCONFIRMED',
    redLedStatus: 'UNCONFIRMED',
    greenLedStatus: 'UNCONFIRMED',
    lastRecordedSecurityState: null, // SYSTEM_SECURE | INTRUSION_DETECTED | DISARMED (deduplicates events)
    pendingCommand: null,
    pendingTimeoutId: null,
    events: loadEventsFromStorage(),
    backendDbAvailable: false,
    telegramConfigured: false,
    intrusionSeq: 0,
    activeIntrusionEventId: null,
  };

  // --------------------------------------------------------------------------
  // UTILITIES (INCLUDING ASIA/KOLKATA IST TIMESTAMP FORMATTING)
  // --------------------------------------------------------------------------
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDate(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function formatTime(d) {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function formatIstTimestamp(dateObj = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).formatToParts(dateObj);

    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });

    const istDate = `${map.day}-${map.month}-${map.year}`; // DD-MM-YYYY
    const dayPeriod = (map.dayPeriod || '').toUpperCase();
    const istTime = `${map.hour}:${map.minute}:${map.second} ${dayPeriod}`.trim(); // HH:MM:SS AM/PM

    const parts24 = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(dateObj);

    const m24 = {};
    parts24.forEach((p) => {
      m24[p.type] = p.value;
    });

    return {
      istDate,
      istTime,
      istDisplay: `${istDate} ${istTime} IST`,
      istCompact: `${m24.year}${m24.month}${m24.day}-${m24.hour}${m24.minute}${m24.second}`,
    };
  }

  function generateEventId(istCompact) {
    state.intrusionSeq += 1;
    const seq = String(state.intrusionSeq).padStart(3, '0');
    return `EVT-${istCompact}-${seq}`;
  }

  function appendStreamLog(text, cls = 'log-muted', timestamp = new Date()) {
    const lineText = `[${formatTime(timestamp)}] ${text}`;
    if (els.serialStreamLog) {
      const row = document.createElement('div');
      row.className = cls;
      row.textContent = lineText;
      els.serialStreamLog.appendChild(row);
      while (els.serialStreamLog.children.length > 150) {
        els.serialStreamLog.removeChild(els.serialStreamLog.firstChild);
      }
      els.serialStreamLog.scrollTop = els.serialStreamLog.scrollHeight;
    }
    if (els.dbgLogStream) {
      const dbgRow = document.createElement('div');
      dbgRow.className = cls;
      dbgRow.textContent = lineText;
      els.dbgLogStream.appendChild(dbgRow);
      while (els.dbgLogStream.children.length > 200) {
        els.dbgLogStream.removeChild(els.dbgLogStream.firstChild);
      }
      els.dbgLogStream.scrollTop = els.dbgLogStream.scrollHeight;
    }
  }

  function appendDebugLog(text, cls = 'log-muted') {
    if (!els.dbgLogStream) return;
    const row = document.createElement('div');
    row.className = cls;
    row.textContent = `[${formatTime(new Date())}] ${text}`;
    els.dbgLogStream.appendChild(row);
    while (els.dbgLogStream.children.length > 200) {
      els.dbgLogStream.removeChild(els.dbgLogStream.firstChild);
    }
    els.dbgLogStream.scrollTop = els.dbgLogStream.scrollHeight;
  }

  function loadEventsFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveEventsToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.events.slice(0, 500)));
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --------------------------------------------------------------------------
  // ARDUINO SERIAL MANAGER INSTANCE
  // --------------------------------------------------------------------------
  const serialManager = new window.ArduinoSerialManager({
    baudRate: 9600,
    onUsbStateChange: handleUsbStateChange,
    onMessage: handleArduinoMessage,
    onUnknownMessage: handleUnknownProtocolMessage,
    onError: handleSerialError,
    onDebug: (dbgMsg) => appendDebugLog(`[DEBUG] ${dbgMsg}`, 'log-muted'),
  });

  if (!serialManager.isSupported()) {
    els.compatBanner.hidden = false;
    els.compatBanner.textContent =
      'Web Serial API is unavailable in this browser/context. Open this page in Google Chrome or Microsoft Edge over localhost or HTTPS to connect your Arduino UNO.';
    els.btnConnect.disabled = true;
  }

  // --------------------------------------------------------------------------
  // SEPARATED STATE RENDERING (USB / INITIALIZATION / MONITORING)
  // --------------------------------------------------------------------------
  function syncConnectionBadges() {
    let badgeText = 'DISCONNECTED';
    let badgeCls = 'state-disconnected';

    if (state.usbConnection === USB_STATES.ERROR || state.monitoringStatus === 'COMMUNICATION ERROR') {
      badgeText = 'COMMUNICATION ERROR';
      badgeCls = 'state-error';
    } else if (state.usbConnection === USB_STATES.CONNECTED) {
      if (state.monitoringStatus === 'MONITORING ACTIVE' || state.monitoringStatus === 'DISARMED') {
        badgeText = state.monitoringStatus;
        badgeCls = state.monitoringStatus === 'MONITORING ACTIVE' ? 'state-monitoring' : 'state-initializing';
      } else {
        badgeText = 'INITIALIZING';
        badgeCls = 'state-initializing';
      }
    }

    els.headerConnPill.className = `header-conn-pill ${badgeCls}`;
    els.headerConnText.textContent = badgeText;
    els.connStateBadge.className = `conn-badge ${badgeCls}`;
    els.connStateBadge.textContent = badgeText;

    if (els.valUsbStatus) els.valUsbStatus.textContent = state.usbConnection;
    if (els.valInitStatus) els.valInitStatus.textContent = state.arduinoInit;
    if (els.valMonitoringStatus) els.valMonitoringStatus.textContent = state.monitoringStatus;
    if (els.statArduinoConn) els.statArduinoConn.textContent = badgeText;
    if (els.dbgConnStatus) {
      els.dbgConnStatus.textContent = `${state.usbConnection} / ${state.arduinoInit} / ${state.monitoringStatus}`;
    }
  }

  function handleUsbStateChange(nextUsbState, meta = {}) {
    const prevUsbState = state.usbConnection;
    state.usbConnection = nextUsbState;
    console.log('[IDS Dashboard] USB state changed:', nextUsbState, meta);

    if (nextUsbState === USB_STATES.CONNECTED) {
      els.connErrorBox.hidden = true;
      if (els.dbgLastError) els.dbgLastError.textContent = 'None';
      els.btnConnect.disabled = true;
      els.btnDisconnect.disabled = false;

      // USB is connected, but hardware initialization awaits IDS_READY
      state.arduinoInit = 'INITIALIZING';
      state.monitoringStatus = 'INITIALIZING';
      els.securityKicker.textContent = 'USB CONNECTED • INITIALIZING';
      els.securityMainState.textContent = 'INITIALIZING ARDUINO';
      els.securityStateDesc.textContent =
        'USB port open at 9600 baud. Waiting for Arduino IDS_READY handshake...';

      setControlsEnabled(true, 'USB connected. Waiting for IDS_READY or send CHECK STATUS.');
      appendStreamLog('USB serial port opened at 9600 baud. Waiting for IDS_READY...', 'log-tx');

      if (prevUsbState !== USB_STATES.CONNECTED) {
        recordEvent({
          eventType: 'ARDUINO_CONNECTED',
          sensorStatus: state.sensorStatus,
          buzzerStatus: state.buzzerStatus,
          description: '[USB] Browser opened Arduino UNO serial port at 9600 baud.',
          source: 'USB',
        });
      }
    } else if (nextUsbState === USB_STATES.DISCONNECTED) {
      clearPendingCommand();
      els.btnConnect.disabled = !serialManager.isSupported();
      els.btnDisconnect.disabled = true;

      state.arduinoInit = 'NOT INITIALIZED';
      state.monitoringStatus = 'OFFLINE';
      resetUnconfirmedHardwareUI();
      setControlsEnabled(false, 'Hardware commands disabled: Connect Arduino UNO via USB Serial first.');

      if (prevUsbState === USB_STATES.CONNECTED) {
        recordEvent({
          eventType: 'ARDUINO_DISCONNECTED',
          sensorStatus: 'OFFLINE',
          buzzerStatus: 'OFFLINE',
          description: `[USB] ${meta.reason || 'Arduino UNO disconnected.'}`,
          source: 'USB',
        });
      }
      appendStreamLog('USB serial connection closed.', 'log-muted');
    } else if (nextUsbState === USB_STATES.ERROR) {
      clearPendingCommand();
      els.btnConnect.disabled = !serialManager.isSupported();
      els.btnDisconnect.disabled = true;

      state.arduinoInit = 'NOT INITIALIZED';
      state.monitoringStatus = 'COMMUNICATION ERROR';
      resetUnconfirmedHardwareUI();
      setControlsEnabled(false, 'Cannot send commands: Serial communication error.');
    }

    syncConnectionBadges();
    updateStatsUI();
  }

  function handleSerialError(message) {
    els.connErrorBox.hidden = false;
    els.connErrorBox.textContent = message;
    if (els.dbgLastError) els.dbgLastError.textContent = message;
    console.error('[IDS Dashboard] Serial error:', message);
    appendStreamLog(`ERROR: ${message}`, 'log-alert');
  }

  function handleUnknownProtocolMessage(rawLine, timestamp) {
    const timeStr = `${formatDate(timestamp)} ${formatTime(timestamp)}`;
    els.valLastMsg.textContent = rawLine;
    els.valLastComm.textContent = formatTime(timestamp);
    if (els.dbgLastMsg) els.dbgLastMsg.textContent = rawLine;
    if (els.dbgLastTime) els.dbgLastTime.textContent = timeStr;

    const errMsg = `Unrecognized serial message "${rawLine}". Upload arduino/home_security_arduino.ino so Arduino sends IDS_READY, SYSTEM_SECURE, and INTRUSION_DETECTED.`;
    els.connErrorBox.hidden = false;
    els.connErrorBox.textContent = errMsg;
    if (els.dbgLastError) els.dbgLastError.textContent = errMsg;

    console.warn('[IDS Dashboard] Unrecognized protocol message:', rawLine);
    appendStreamLog(`RX ← ${rawLine} (UNRECOGNIZED)`, 'log-alert', timestamp);
  }

  function resetUnconfirmedHardwareUI() {
    state.operatingMode = 'OFFLINE';
    state.securityStatus = 'UNCONFIRMED';
    state.sensorStatus = 'UNCONFIRMED';
    state.buzzerStatus = 'UNCONFIRMED';
    state.redLedStatus = 'UNCONFIRMED';
    state.greenLedStatus = 'UNCONFIRMED';
    state.lastRecordedSecurityState = null;

    els.operatingModeBadge.textContent = 'MODE: OFFLINE';
    els.securityCard.className = 'dash-card glow-card security-hero-card state-offline';
    els.securityKicker.textContent = 'HARDWARE NOT CONNECTED';
    els.securityMainState.textContent = 'AWAITING ARDUINO';
    els.securityStateDesc.textContent =
      'Connect your physical Arduino UNO via USB Serial to receive live IR intrusion status.';

    setHardwareCard(els.dotIr, els.valIr, els.noteIr, 'offline', 'UNCONFIRMED', 'Active LOW detection • Waiting for Arduino');
    setHardwareCard(els.dotBuzzer, els.valBuzzer, els.noteBuzzer, 'offline', 'UNCONFIRMED', 'Active Piezo Alarm • Waiting for Arduino');
    setHardwareCard(els.dotRedLed, els.valRedLed, els.noteRedLed, 'offline', 'UNCONFIRMED', 'Intrusion Indicator • Waiting for Arduino');
    setHardwareCard(els.dotGreenLed, els.valGreenLed, els.noteGreenLed, 'offline', 'UNCONFIRMED', 'Secure Indicator • Waiting for Arduino');
  }

  // --------------------------------------------------------------------------
  // INCOMING STANDARDIZED ARDUINO PROTOCOL HANDLER
  // --------------------------------------------------------------------------
  function ensureHardwareInitialized() {
    if (state.arduinoInit !== 'IDS_READY') {
      state.arduinoInit = 'IDS_READY';
    }
    if (state.monitoringStatus !== 'DISARMED') {
      state.monitoringStatus = 'MONITORING ACTIVE';
    }
  }

  function handleArduinoMessage(msg, timestamp) {
    const timeStr = `${formatDate(timestamp)} ${formatTime(timestamp)}`;
    console.log('[IDS Dashboard] Protocol message received:', { msg, timestamp: timeStr });

    els.valLastMsg.textContent = msg;
    els.valLastComm.textContent = formatTime(timestamp);
    if (els.dbgLastMsg) els.dbgLastMsg.textContent = msg;
    if (els.dbgLastTime) els.dbgLastTime.textContent = timeStr;
    if (els.dbgLastError) els.dbgLastError.textContent = 'None';
    els.connErrorBox.hidden = true;

    appendStreamLog(`RX ← ${msg}`, msg === 'INTRUSION_DETECTED' ? 'log-alert' : 'log-rx', timestamp);

    if (msg === 'IDS_READY') {
      state.arduinoInit = 'IDS_READY';
      state.monitoringStatus = 'MONITORING ACTIVE';
      state.securityStatus = 'MONITORING ACTIVE';

      els.securityKicker.textContent = 'ARDUINO INITIALIZED SUCCESSFULLY';
      els.securityMainState.textContent = 'MONITORING ACTIVE';
      els.securityStateDesc.textContent =
        'Arduino UNO initialized (IDS_READY). Receiving real-time IR sensor telemetry.';

      syncConnectionBadges();
      updateStatsUI();

      recordEvent({
        eventType: 'IDS_READY',
        sensorStatus: 'INITIALIZED',
        buzzerStatus: 'OFF',
        description: '[HARDWARE] Arduino initialized successfully (IDS_READY).',
        source: 'HARDWARE',
      });
      return;
    }

    if (msg === 'ARMED') {
      ensureHardwareInitialized();
      state.operatingMode = 'ARMED';
      state.monitoringStatus = 'MONITORING ACTIVE';
      els.operatingModeBadge.textContent = 'MODE: ARMED';

      resolvePendingCommand('ARM', 'Arduino confirmed: System ARMED.');
      syncConnectionBadges();

      recordEvent({
        eventType: 'SYSTEM_ARMED',
        sensorStatus: state.sensorStatus,
        buzzerStatus: state.buzzerStatus,
        description: '[HARDWARE] Intrusion monitoring enabled (ARMED).',
        source: 'HARDWARE',
      });
      return;
    }

    if (msg === 'DISARMED') {
      state.arduinoInit = 'IDS_READY';
      state.monitoringStatus = 'DISARMED';
      state.operatingMode = 'DISARMED';
      state.securityStatus = 'DISARMED';
      state.sensorStatus = 'MONITORING PAUSED';
      state.buzzerStatus = 'OFF';
      state.redLedStatus = 'OFF';
      state.greenLedStatus = 'OFF';

      els.operatingModeBadge.textContent = 'MODE: DISARMED';
      els.securityCard.className = 'dash-card glow-card security-hero-card state-disarmed';
      els.securityKicker.textContent = 'MONITORING PAUSED';
      els.securityMainState.textContent = 'SYSTEM DISARMED';
      els.securityStateDesc.textContent =
        'Intrusion detection disabled by Arduino UNO. Buzzer and warning LEDs are OFF.';

      setHardwareCard(els.dotIr, els.valIr, els.noteIr, 'on-amber', 'DISARMED', 'Monitoring paused via DISARM command');
      setHardwareCard(els.dotBuzzer, els.valBuzzer, els.noteBuzzer, 'off', 'OFF', 'Pin D8 LOW • Alarm OFF');
      setHardwareCard(els.dotRedLed, els.valRedLed, els.noteRedLed, 'off', 'OFF', 'Pin D9 LOW • Warning LED OFF');
      setHardwareCard(els.dotGreenLed, els.valGreenLed, els.noteGreenLed, 'off', 'OFF', 'Pin D10 LOW • Standby');

      resolvePendingCommand('DISARM', 'Arduino confirmed: System DISARMED and alarm outputs OFF.');
      syncConnectionBadges();

      if (state.lastRecordedSecurityState !== 'DISARMED') {
        state.lastRecordedSecurityState = 'DISARMED';
        recordEvent({
          eventType: 'SYSTEM_DISARMED',
          sensorStatus: 'PAUSED',
          buzzerStatus: 'OFF',
          description: '[HARDWARE] System disarmed; Buzzer and warning LEDs turned OFF.',
          source: 'HARDWARE',
        });
      }
      updateStatsUI();
      return;
    }

    if (msg === 'SYSTEM_SECURE') {
      ensureHardwareInitialized();
      state.monitoringStatus = 'MONITORING ACTIVE';
      state.operatingMode = 'ARMED';
      state.securityStatus = 'SYSTEM SECURE';
      state.sensorStatus = 'NO INTRUSION';
      state.buzzerStatus = 'OFF';
      state.redLedStatus = 'OFF';
      state.greenLedStatus = 'ON';

      els.operatingModeBadge.textContent = 'MODE: ARMED';
      els.securityCard.className = 'dash-card glow-card security-hero-card state-secure';
      els.securityKicker.textContent = 'MONITORING ACTIVE • PERIMETER CLEAR';
      els.securityMainState.textContent = 'SYSTEM SECURE';
      els.securityStateDesc.textContent =
        'IR sensor reports no obstacle. Green LED (D10) ON, Red LED (D9) OFF, Buzzer (D8) OFF.';

      setHardwareCard(els.dotIr, els.valIr, els.noteIr, 'on-green', 'NO INTRUSION', 'No object detected on Pin D2');
      setHardwareCard(els.dotBuzzer, els.valBuzzer, els.noteBuzzer, 'off', 'OFF', 'Pin D8 LOW • Silent');
      setHardwareCard(els.dotRedLed, els.valRedLed, els.noteRedLed, 'off', 'OFF', 'Pin D9 LOW • Standby');
      setHardwareCard(els.dotGreenLed, els.valGreenLed, els.noteGreenLed, 'on-green', 'ON', 'Pin D10 HIGH • System Secure');

      resolvePendingCommand('STATUS', 'Arduino status confirmed: SYSTEM SECURE.');
      syncConnectionBadges();

      if (state.lastRecordedSecurityState !== 'SYSTEM_SECURE') {
        state.lastRecordedSecurityState = 'SYSTEM_SECURE';
        state.activeIntrusionEventId = null;
        cameraManager.resetActiveWorkflow();
        recordEvent({
          eventType: 'SYSTEM_SECURE',
          sensorStatus: 'NO INTRUSION',
          buzzerStatus: 'OFF',
          description: '[HARDWARE] IR sensor clear -> Green LED ON, Red LED OFF, Buzzer OFF.',
          source: 'HARDWARE',
        });
      }
      updateStatsUI();
      return;
    }

    if (msg === 'INTRUSION_DETECTED') {
      ensureHardwareInitialized();
      state.monitoringStatus = 'MONITORING ACTIVE';
      state.operatingMode = 'ARMED';
      state.securityStatus = 'INTRUSION DETECTED';
      state.sensorStatus = 'OBJECT DETECTED';
      state.buzzerStatus = 'ON';
      state.redLedStatus = 'ON';
      state.greenLedStatus = 'OFF';

      els.operatingModeBadge.textContent = 'MODE: ARMED';
      els.securityCard.className = 'dash-card glow-card security-hero-card state-intrusion';
      els.securityKicker.textContent = 'MONITORING ACTIVE • PHYSICAL IR TRIGGERED';
      els.securityMainState.textContent = 'INTRUSION DETECTED';
      els.securityStateDesc.textContent =
        'Object detected on Pin D2! Arduino turned Red LED (D9) ON, Buzzer (D8) ON, Green LED (D10) OFF.';

      setHardwareCard(els.dotIr, els.valIr, els.noteIr, 'on-red', 'OBJECT DETECTED', 'IR object detection triggered on D2');
      setHardwareCard(els.dotBuzzer, els.valBuzzer, els.noteBuzzer, 'on-red', 'ON', 'Pin D8 HIGH • Audible Alarm Active');
      setHardwareCard(els.dotRedLed, els.valRedLed, els.noteRedLed, 'on-red', 'ON', 'Pin D9 HIGH • Alert Active');
      setHardwareCard(els.dotGreenLed, els.valGreenLed, els.noteGreenLed, 'off', 'OFF', 'Pin D10 LOW • Overridden');

      resolvePendingCommand('STATUS', 'Arduino status confirmed: INTRUSION DETECTED.');
      syncConnectionBadges();

      if (state.lastRecordedSecurityState !== 'INTRUSION_DETECTED') {
        state.lastRecordedSecurityState = 'INTRUSION_DETECTED';
        const detectedAt = timestamp instanceof Date ? timestamp : new Date();
        const istInfo = formatIstTimestamp(detectedAt);
        const eventId = generateEventId(istInfo.istCompact);
        state.activeIntrusionEventId = eventId;

        if (els.tgLastIntrusionDt) {
          els.tgLastIntrusionDt.textContent = istInfo.istDisplay;
        }

        recordEvent({
          eventType: 'INTRUSION_DETECTED',
          sensorStatus: 'OBJECT DETECTED',
          buzzerStatus: 'ON',
          description: `[HARDWARE] Intrusion detected (${eventId}) at ${istInfo.istDisplay}.`,
          source: 'HARDWARE',
        });
        handleIntrusionAutomation({ eventId, istInfo });
      }
      updateStatsUI();
      return;
    }

    if (msg === 'ERR_UNKNOWN_CMD') {
      clearPendingCommand();
      showControlFeedback('Arduino rejected an unknown serial command.', true);
    }
  }

  function setHardwareCard(dotEl, valEl, noteEl, dotState, valueText, noteText) {
    dotEl.className = `indicator-dot ${dotState}`;
    valEl.textContent = valueText;
    noteEl.textContent = noteText;
  }

  // --------------------------------------------------------------------------
  // SYSTEM CONTROLS (ARM / DISARM / CHECK STATUS)
  // --------------------------------------------------------------------------
  function setControlsEnabled(enabled, feedbackText) {
    els.btnArm.disabled = !enabled;
    els.btnDisarm.disabled = !enabled;
    els.btnStatus.disabled = !enabled;
    if (feedbackText) {
      showControlFeedback(feedbackText, !enabled);
    }
  }

  function showControlFeedback(msg, isWarn = false) {
    els.ctrlFeedbackMsg.textContent = msg;
    els.ctrlFeedbackMsg.className = `ctrl-feedback-msg ${isWarn ? 'is-warn' : 'is-ok'}`;
  }

  function clearPendingCommand() {
    if (state.pendingTimeoutId) {
      clearTimeout(state.pendingTimeoutId);
      state.pendingTimeoutId = null;
    }
    state.pendingCommand = null;
    els.cmdPendingTag.hidden = true;
  }

  function resolvePendingCommand(ackType, successMsg) {
    if (!state.pendingCommand) return;
    const pending = state.pendingCommand;

    const matches =
      (pending === 'ARM' && ackType === 'ARM') ||
      (pending === 'DISARM' && ackType === 'DISARM') ||
      (pending === 'STATUS' && (ackType === 'STATUS' || ackType === 'DISARM'));

    if (matches) {
      clearPendingCommand();
      showControlFeedback(successMsg, false);
    }
  }

  async function sendHardwareCommand(cmd) {
    if (!serialManager.isReadyForCommands()) {
      showControlFeedback('Command blocked: Arduino UNO is not connected.', true);
      return;
    }

    clearPendingCommand();
    state.pendingCommand = cmd;
    els.cmdPendingTag.textContent = `Sending ${cmd}... waiting for Arduino confirmation`;
    els.cmdPendingTag.hidden = false;

    try {
      await serialManager.sendCommand(cmd);
      appendStreamLog(`TX → ${cmd}`, 'log-tx');

      state.pendingTimeoutId = setTimeout(() => {
        if (state.pendingCommand === cmd) {
          clearPendingCommand();
          showControlFeedback(
            `Timed out waiting for Arduino confirmation for ${cmd}. Ensure arduino/home_security_arduino.ino is uploaded.`,
            true
          );
        }
      }, 3500);
    } catch (err) {
      clearPendingCommand();
      showControlFeedback(err.message || 'Failed to send command to Arduino.', true);
    }
  }

  els.btnConnect.addEventListener('click', () => serialManager.connect());
  els.btnDisconnect.addEventListener('click', () => serialManager.disconnect());
  els.btnArm.addEventListener('click', () => sendHardwareCommand('ARM'));
  els.btnDisarm.addEventListener('click', () => sendHardwareCommand('DISARM'));
  els.btnStatus.addEventListener('click', () => sendHardwareCommand('STATUS'));
  els.btnClearDebug?.addEventListener('click', () => {
    if (els.dbgLogStream) {
      els.dbgLogStream.innerHTML = '<div class="log-muted">[DEBUG] Debug log cleared.</div>';
    }
  });

  // --------------------------------------------------------------------------
  // EVENT HISTORY + STATISTICS + MYSQL SYNC
  // --------------------------------------------------------------------------
  function recordEvent({ eventType, sensorStatus, buzzerStatus, description, source }) {
    const now = new Date();
    const nextId = state.events.length > 0 ? Math.max(...state.events.map((e) => Number(e.id) || 0)) + 1 : 1;

    const entry = {
      id: nextId,
      date: formatDate(now),
      time: formatTime(now),
      timestamp: `${formatDate(now)} ${formatTime(now)}`,
      eventType,
      sensorStatus,
      buzzerStatus,
      ledStatus: `RED:${state.redLedStatus},GREEN:${state.greenLedStatus}`,
      operatingMode: state.operatingMode,
      source: source || 'HARDWARE',
      description,
    };

    state.events.unshift(entry);
    saveEventsToStorage();
    renderEventsTable();
    updateStatsUI();

    syncEventToBackend(entry);
  }

  async function syncEventToBackend(entry) {
    try {
      const res = await fetch('backend/api/events.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_type: entry.eventType,
          event_timestamp: entry.timestamp,
          sensor_status: entry.sensorStatus,
          buzzer_status: entry.buzzerStatus,
          led_status: entry.ledStatus,
          operating_mode: entry.operatingMode,
          source: entry.source,
          description: entry.description,
        }),
      });
      if (res.ok) {
        state.backendDbAvailable = true;
        els.storagePill.textContent = 'Storage: MySQL + LocalStorage';
      }
    } catch (_) {
      // Backend optional; localStorage remains active
    }
  }

  async function checkBackendDatabase() {
    try {
      const res = await fetch('backend/api/events.php', { method: 'GET' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && data.configured) {
        state.backendDbAvailable = true;
        els.storagePill.textContent = 'Storage: MySQL + LocalStorage';
        if (state.events.length === 0 && Array.isArray(data.events) && data.events.length > 0) {
          state.events = data.events.map((row) => {
            const parts = String(row.event_timestamp || '').split(' ');
            return {
              id: Number(row.id),
              date: parts[0] || '',
              time: parts[1] || '',
              timestamp: row.event_timestamp,
              eventType: row.event_type,
              sensorStatus: row.sensor_status,
              buzzerStatus: row.buzzer_status,
              ledStatus: row.led_status,
              operatingMode: row.operating_mode,
              source: row.source || 'HARDWARE',
              description: row.description,
            };
          });
          saveEventsToStorage();
          renderEventsTable();
          updateStatsUI();
        }
      }
    } catch (_) {
      els.storagePill.textContent = 'Storage: Browser LocalStorage (DB Optional)';
    }
  }

  function renderEventsTable() {
    const query = (els.searchInput.value || '').trim().toLowerCase();
    const filtered = state.events.filter((evt) => {
      if (!query) return true;
      return (
        String(evt.id).includes(query) ||
        evt.date.toLowerCase().includes(query) ||
        evt.time.toLowerCase().includes(query) ||
        evt.eventType.toLowerCase().includes(query) ||
        evt.sensorStatus.toLowerCase().includes(query) ||
        evt.buzzerStatus.toLowerCase().includes(query) ||
        evt.description.toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      els.eventsTableBody.innerHTML =
        '<tr class="empty-row"><td colspan="7">No matching events recorded.</td></tr>';
      return;
    }

    els.eventsTableBody.innerHTML = filtered
      .map((evt) => {
        const badgeCls =
          evt.eventType === 'INTRUSION_DETECTED'
            ? 'intrusion'
            : evt.eventType === 'SYSTEM_SECURE'
            ? 'secure'
            : 'system';
        return `
          <tr>
            <td class="mono">#${escapeHtml(evt.id)}</td>
            <td class="mono">${escapeHtml(evt.date)}</td>
            <td class="mono">${escapeHtml(evt.time)}</td>
            <td><span class="evt-pill ${badgeCls}">${escapeHtml(evt.eventType)}</span></td>
            <td class="mono">${escapeHtml(evt.sensorStatus)}</td>
            <td class="mono">${escapeHtml(evt.buzzerStatus)}</td>
            <td>${escapeHtml(evt.description)}</td>
          </tr>
        `;
      })
      .join('');
  }

  function updateStatsUI() {
    const intrusions = state.events.filter((e) => e.eventType === 'INTRUSION_DETECTED');
    const secures = state.events.filter((e) => e.eventType === 'SYSTEM_SECURE');

    els.statTotalIntrusions.textContent = String(intrusions.length);
    els.statTotalSecure.textContent = String(secures.length);

    if (state.usbConnection === USB_STATES.CONNECTED && state.securityStatus !== 'UNCONFIRMED') {
      els.statCurrentStatus.textContent = state.securityStatus;
    } else {
      els.statCurrentStatus.textContent = 'Unavailable';
    }

    els.statLastIntrusion.textContent = intrusions.length > 0 ? intrusions[0].timestamp : 'Unavailable';
  }

  els.searchInput.addEventListener('input', renderEventsTable);

  els.btnExportCsv.addEventListener('click', () => {
    const headers = ['Event ID', 'Date', 'Time', 'Event Type', 'Sensor Status', 'Buzzer Status', 'Description'];
    const rows = state.events.map((e) =>
      [e.id, e.date, e.time, e.eventType, e.sensorStatus, e.buzzerStatus, e.description]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ids-events-${formatDate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  els.btnClearHistory.addEventListener('click', async () => {
    state.events = [];
    state.lastRecordedSecurityState = null;
    saveEventsToStorage();
    renderEventsTable();
    updateStatsUI();
    if (state.backendDbAvailable) {
      try {
        await fetch('backend/api/events.php', { method: 'DELETE' });
      } catch (_) {}
    }
  });

  // --------------------------------------------------------------------------
  // CAMERA MONITORING (CameraRecorderManager) & TELEGRAM ALERTS
  // --------------------------------------------------------------------------
  const REC_STATES = window.HSS_RECORDING_STATES || {
    OFF: 'CAMERA OFF',
    READY: 'CAMERA READY',
    RECORDING: 'RECORDING',
    SAVED: 'VIDEO SAVED',
    UPLOADING: 'VIDEO UPLOAD IN PROGRESS',
    SENT: 'VIDEO SENT TO TELEGRAM',
    FAILED: 'VIDEO UPLOAD FAILED',
  };

  const cameraManager = new window.CameraRecorderManager({
    videoEl: els.webcamPreview,
    onCameraStatusChange: (camState, detail) => {
      const isLive = camState === 'CONNECTED';
      if (els.camPlaceholder) els.camPlaceholder.style.display = isLive ? 'none' : 'grid';
      if (els.camStatusChip) {
        els.camStatusChip.textContent = isLive ? 'CAMERA LIVE' : `CAMERA ${camState}`;
        els.camStatusChip.className = `cam-status-chip ${isLive ? 'live' : camState === 'DISCONNECTED' ? '' : 'warn'}`;
      }
      if (els.tgCamStatus) els.tgCamStatus.textContent = camState;
      if (els.btnStartCam) els.btnStartCam.disabled = isLive;
      if (els.btnStopCam) els.btnStopCam.disabled = !isLive;
      if (detail && els.camRecStatus && !isLive) {
        els.camRecStatus.textContent = detail;
      }
    },
    onRecordingStatusChange: (recState, detail, downloadMeta) => {
      if (els.tgRecStatus) els.tgRecStatus.textContent = recState;
      if (els.camRecordingBadge) {
        els.camRecordingBadge.textContent = recState;
        let cls = 'cam-status-chip';
        if (recState === REC_STATES.READY || recState === REC_STATES.SAVED || recState === REC_STATES.SENT) {
          cls += ' live';
        } else if (recState === REC_STATES.RECORDING) {
          cls += ' recording';
        } else if (recState === REC_STATES.UPLOADING || recState === REC_STATES.FAILED) {
          cls += ' warn';
        }
        els.camRecordingBadge.className = cls;
      }
      if (els.camRecStatus) {
        if (downloadMeta && downloadMeta.url) {
          els.camRecStatus.innerHTML =
            `${escapeHtml(detail)} <a href="${downloadMeta.url}" download="${escapeHtml(downloadMeta.filename)}">Download Clip</a>`;
        } else if (detail) {
          els.camRecStatus.textContent = detail;
        }
      }
    },
  });

  const telegramManager = new window.TelegramAlertManager({
    endpoint: 'backend/api/telegram_alert.php',
  });

  els.btnStartCam.addEventListener('click', () => cameraManager.startCamera({ enablePreRoll: true }));
  els.btnStopCam.addEventListener('click', () => cameraManager.stopCamera());
  els.btnTestCam?.addEventListener('click', async () => {
    const res = await cameraManager.testCamera();
    if (els.camRecStatus) {
      els.camRecStatus.textContent = res.ok ? res.message : res.reason;
    }
  });

  async function checkTelegramConfig() {
    const res = await telegramManager.checkConfiguration();
    state.telegramConfigured = res.configured;

    els.tgConfigChip.textContent = res.configured ? 'CONFIGURED' : 'NOT CONFIGURED';
    els.tgConfigChip.className = `tg-config-chip ${res.configured ? 'configured' : 'unconfigured'}`;
    if (els.tgConnStatus) {
      els.tgConnStatus.textContent = res.configured ? 'CONNECTED (SERVER READY)' : 'UNCONFIGURED';
    }
    els.tgStatusLog.textContent = res.message;
  }

  els.btnCheckTelegram.addEventListener('click', checkTelegramConfig);

  els.btnTestTelegram?.addEventListener('click', async () => {
    els.btnTestTelegram.disabled = true;
    const istInfo = formatIstTimestamp(new Date());
    els.tgStatusLog.textContent = 'Sending test Telegram notification...';
    try {
      const res = await telegramManager.sendTestAlert({
        istDate: istInfo.istDate,
        istTime: istInfo.istTime,
      });
      els.tgStatusLog.textContent = res.message;
      if (els.tgLastNotifyStatus) {
        els.tgLastNotifyStatus.textContent = res.ok
          ? `Test Sent (${istInfo.istTime} IST)`
          : `Test Failed: ${res.message}`;
      }
    } finally {
      els.btnTestTelegram.disabled = false;
    }
  });

  async function handleIntrusionAutomation({ eventId, istInfo }) {
    let videoResult = { ok: false, reason: 'Auto-record disabled or camera not active.' };

    if (els.chkAutoRecord.checked) {
      if (cameraManager.isCameraActive()) {
        videoResult = await cameraManager.recordIntrusionEvent({
          eventId,
          istStamp: istInfo.istCompact,
          tryAutoStart: false,
        });
      } else {
        // Attempt permission request if user enabled auto-record; gracefully fallback if denied/unavailable
        videoResult = await cameraManager.recordIntrusionEvent({
          eventId,
          istStamp: istInfo.istCompact,
          tryAutoStart: true,
        });
      }
    }

    if (!els.chkTelegramAlerts.checked) {
      if (els.tgLastNotifyStatus) els.tgLastNotifyStatus.textContent = 'Skipped (Auto-alerts disabled)';
      return;
    }

    if (!state.telegramConfigured) {
      const msg = 'Alert not sent: Telegram credentials are not configured on the PHP server.';
      els.tgStatusLog.textContent = msg;
      if (els.tgLastNotifyStatus) els.tgLastNotifyStatus.textContent = 'Failed (Not Configured)';
      if (els.tgLastUploadStatus) els.tgLastUploadStatus.textContent = REC_STATES.FAILED;
      return;
    }

    if (videoResult.ok) {
      cameraManager.setRecordingStatus(
        REC_STATES.UPLOADING,
        `Uploading ${videoResult.filename} to PHP backend...`
      );
      if (els.tgLastUploadStatus) els.tgLastUploadStatus.textContent = REC_STATES.UPLOADING;
    } else if (els.tgLastUploadStatus) {
      els.tgLastUploadStatus.textContent = `No Video (${videoResult.reason})`;
    }

    const sendRes = await telegramManager.sendIntrusionAlert({
      eventId,
      istDate: istInfo.istDate,
      istTime: istInfo.istTime,
      videoBlob: videoResult.ok ? videoResult.blob : null,
      filename: videoResult.ok ? videoResult.filename : '',
      videoNote: videoResult.ok ? '' : videoResult.reason,
    });

    els.tgStatusLog.textContent = sendRes.message;

    if (sendRes.ok && sendRes.videoSent) {
      cameraManager.setRecordingStatus(
        REC_STATES.SENT,
        `Video sent to Telegram for ${eventId}.`,
        { url: videoResult.previewUrl, filename: videoResult.filename }
      );
      if (els.tgLastNotifyStatus) els.tgLastNotifyStatus.textContent = `Sent + Video (${eventId})`;
      if (els.tgLastUploadStatus) els.tgLastUploadStatus.textContent = REC_STATES.SENT;
    } else if (sendRes.ok) {
      if (els.tgLastNotifyStatus) els.tgLastNotifyStatus.textContent = `Text Alert Sent (${eventId})`;
      if (els.tgLastUploadStatus) {
        els.tgLastUploadStatus.textContent = videoResult.ok
          ? REC_STATES.FAILED
          : `Text-Only (${videoResult.reason})`;
      }
    } else {
      if (videoResult.ok) {
        cameraManager.setRecordingStatus(REC_STATES.FAILED, sendRes.message);
      }
      if (els.tgLastNotifyStatus) {
        els.tgLastNotifyStatus.textContent = sendRes.textFallbackSent
          ? `Text Fallback Sent (${eventId})`
          : `Failed: ${sendRes.message}`;
      }
      if (els.tgLastUploadStatus) els.tgLastUploadStatus.textContent = REC_STATES.FAILED;
    }
  }

  // --------------------------------------------------------------------------
  // INITIALIZE DASHBOARD
  // --------------------------------------------------------------------------
  syncConnectionBadges();
  renderEventsTable();
  updateStatsUI();
  checkBackendDatabase();
  checkTelegramConfig();

  window.addEventListener('beforeunload', () => {
    cameraManager.stopCamera();
    serialManager.destroy();
  });
})();
