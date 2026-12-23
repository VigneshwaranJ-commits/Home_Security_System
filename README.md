# Home Security System — Arduino UNO & Live IDS Monitoring

**Author:** Vigneshwaran J  
**Platform:** Arduino UNO + Web Serial API + HTML5/CSS3/JS + Optional PHP/MySQL & Telegram Bot

---

## Project Structure

```text
Home_Security_System/
├── index.html                        # Animated Homepage (navigates to ids-monitoring.html)
├── ids-monitoring.html               # Real-Time IDS Monitoring Dashboard
├── assets/
│   ├── css/
│   │   ├── styles.css                # Homepage styling & 2D/3D animations
│   │   └── dashboard.css             # IDS Dashboard Charcoal + Orange + Amber theme
│   ├── js/
│   │   ├── main.js                   # Homepage controller
│   │   ├── animations-2d.js          # 2D canvas animations
│   │   ├── scenes-3d.js              # Three.js 3D hero & hardware scenes
│   │   ├── arduino-serial.js         # Decoupled Web Serial API manager (9600 baud)
│   │   ├── camera.js                 # MediaDevices + rolling-buffer MediaRecorder
│   │   ├── telegram.js               # Frontend Telegram alert client (no secrets)
│   │   ├── dashboard.js              # Live IDS Dashboard logic & IST event pipeline
│   │   └── vendor/three.min.js       # Local Three.js bundle
│   └── images/hero-house.jpg
├── arduino/
│   └── home_security_arduino.ino     # Arduino UNO sketch (IR + Buzzer + LEDs + Serial)
├── backend/
│   ├── config/config.php             # Server-side env loader (.env / OS env vars) & PDO
│   ├── uploads/                      # Protected temporary staging dir (.htaccess denied)
│   └── api/
│       ├── events.php                # Prepared-statement MySQL event log endpoint
│       └── telegram_alert.php        # Secure Telegram sendVideo / sendMessage endpoint
├── database/
│   └── home_security_system.sql      # MySQL schema for `home_security_system`
├── .env.example                      # Template for server-side credentials
└── README.md
```

---

## Physical Hardware Wiring (Arduino UNO)

| Component | Arduino UNO Pin | Notes |
|---|---|---|
| IR Sensor `OUT` | `D2` | Configurable polarity (`IR_ACTIVE_LOW = true` by default) |
| IR Sensor `VCC` | `5V` | Regulated 5V supply |
| IR Sensor `GND` | `GND` | Common ground |
| Active Buzzer (`+`) | `D8` | Use an NPN transistor driver (e.g., 2N2222 + 1kΩ base resistor) if buzzer draws >20 mA |
| Active Buzzer (`-`) | `GND` | Common ground |
| Red LED Anode (`+`) | `D9` | **Must use a 220Ω or 330Ω series resistor** |
| Green LED Anode (`+`) | `D10` | **Must use a 220Ω or 330Ω series resistor** |
| LED Cathodes (`-`) | `GND` | Common ground |

---

## Uploading the Arduino Sketch

1. Open **Arduino IDE**.
2. Open `arduino/home_security_arduino.ino`.
3. Select **Tools → Board → Arduino UNO**.
4. Select **Tools → Port → COMx** (your Arduino UNO port).
5. Click **Upload**.
6. **Important:** Close the Arduino IDE **Serial Monitor** before connecting from the website, because only one application can hold the COM port at a time.

---

## Running the Website Locally

The Web Serial API requires **Google Chrome** or **Microsoft Edge** over `http://localhost` or `https://`.

### Option A: USB Monitoring + LocalStorage (Python / Any Static Server)

```powershell
cd d:\My_Logs\My_Projects\Home_Security_System
python -m http.server 8000
```

Open `http://localhost:8000/` in Chrome or Edge and click **OPEN IDS MONITORING**.

### Option B: Full Stack with PHP + Automatic Telegram Video Alerts (+ Optional MySQL)

1. Configure server-side environment variables (either OS environment variables or `.env` copied from `.env.example`, never committed to Git):
   - `HSS_TELEGRAM_BOT_TOKEN`
   - `HSS_TELEGRAM_CHAT_ID`
   - `HSS_VIDEO_RETENTION_MINUTES` (`0` = delete temporary video immediately after Telegram delivery; `> 0` = retain locally for N minutes)
2. Ensure `backend/uploads/` is writable by PHP (`.htaccess` blocks direct web access).
3. Start the PHP server (important: PHP is required for `backend/api/telegram_alert.php`):
   ```powershell
   cd d:\My_Logs\My_Projects\Home_Security_System
   php -S localhost:8000
   ```
4. Open `http://localhost:8000/ids-monitoring.html` in **Google Chrome** or **Microsoft Edge**, allow **Camera** permission (**Start Camera** / **TEST CAMERA**), click **TEST TELEGRAM**, and connect your **Arduino UNO**.
5. *(Optional MySQL)* Import `database/home_security_system.sql` into MySQL / phpMyAdmin and configure `HSS_DB_*` in `.env` / OS env.
