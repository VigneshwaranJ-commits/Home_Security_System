/* ============================================================================
 * ARDUINO UNO WEB SERIAL COMMUNICATION MANAGER
 * Pure serial transport & line-framing layer (decoupled from dashboard UI).
 * Uses Chrome/Edge Web Serial API at 9600 baud.
 *
 * Separates:
 *   - USB Serial Connection: CONNECTED / DISCONNECTED / COMMUNICATION ERROR
 *   - Standardized Newline-Delimited Protocol Parsing (UPPERCASE + trim)
 * ============================================================================ */

(function (global) {
  'use strict';

  const USB_STATES = Object.freeze({
    DISCONNECTED: 'DISCONNECTED',
    CONNECTED: 'CONNECTED',
    ERROR: 'COMMUNICATION ERROR',
  });

  const VALID_PROTOCOL_MESSAGES = Object.freeze(
    new Set([
      'IDS_READY',
      'SYSTEM_SECURE',
      'INTRUSION_DETECTED',
      'ARMED',
      'DISARMED',
      'ERR_UNKNOWN_CMD',
    ])
  );

  class ArduinoSerialManager {
    constructor(options = {}) {
      this.baudRate = options.baudRate || 9600;
      this.onUsbStateChange =
        typeof options.onUsbStateChange === 'function' ? options.onUsbStateChange : () => {};
      this.onMessage = typeof options.onMessage === 'function' ? options.onMessage : () => {};
      this.onUnknownMessage =
        typeof options.onUnknownMessage === 'function' ? options.onUnknownMessage : () => {};
      this.onError = typeof options.onError === 'function' ? options.onError : () => {};
      this.onDebug = typeof options.onDebug === 'function' ? options.onDebug : () => {};

      this.port = null;
      this.reader = null;
      this.writer = null;
      this.decoder = new TextDecoder('utf-8');
      this.encoder = new TextEncoder();

      this.isConnecting = false;
      this.isDisconnecting = false;
      this.keepReading = false;
      this.usbState = USB_STATES.DISCONNECTED;
      this.hasReceivedProtocolMsg = false;
      this.readBuffer = '';
      this.statusProbeTimer = null;

      this._handleHardwareDisconnect = this._handleHardwareDisconnect.bind(this);

      if (this.isSupported()) {
        navigator.serial.addEventListener('disconnect', this._handleHardwareDisconnect);
      }
    }

    isSupported() {
      return typeof navigator !== 'undefined' && 'serial' in navigator;
    }

    isUsbConnected() {
      return Boolean(this.port && this.usbState === USB_STATES.CONNECTED);
    }

    isReadyForCommands() {
      return Boolean(this.port && this.port.writable && this.isUsbConnected());
    }

    _debug(msg, data) {
      if (data !== undefined) {
        console.log(`[ArduinoSerial] ${msg}`, data);
      } else {
        console.log(`[ArduinoSerial] ${msg}`);
      }
      this.onDebug(msg, new Date());
    }

    _setUsbState(nextState, meta = {}) {
      this.usbState = nextState;
      this._debug(`USB State -> ${nextState}`, meta);
      this.onUsbStateChange(nextState, meta);
    }

    _clearProbeTimer() {
      if (this.statusProbeTimer) {
        clearTimeout(this.statusProbeTimer);
        this.statusProbeTimer = null;
      }
    }

    async connect() {
      if (!this.isSupported()) {
        const msg = 'Web Serial API is not supported. Use Google Chrome or Microsoft Edge on localhost or HTTPS.';
        this._setUsbState(USB_STATES.ERROR, { reason: msg });
        this.onError(msg);
        return false;
      }

      if (this.isConnecting || this.isDisconnecting) {
        this.onError('A serial connection transition is already in progress.');
        return false;
      }

      if (this.port) {
        this.onError('Arduino is already connected. Disconnect before opening another port.');
        return false;
      }

      this.isConnecting = true;
      this.readBuffer = '';
      this.hasReceivedProtocolMsg = false;
      this.decoder = new TextDecoder('utf-8');

      try {
        this._debug('Requesting serial port from browser...');
        const selectedPort = await navigator.serial.requestPort();

        this._debug(`Opening serial port at ${this.baudRate} baud...`);
        await selectedPort.open({ baudRate: this.baudRate });
        this.port = selectedPort;

        // Assert DTR so Arduino UNO / CH340 / 16U2 / 32U4 transmits cleanly
        try {
          await this.port.setSignals({ dataTerminalReady: true, requestToSend: false });
          this._debug('Asserted DTR signal (dataTerminalReady: true).');
        } catch (sigErr) {
          this._debug('setSignals not supported by driver (continuing):', sigErr.message);
        }

        // USB port is now open (hardware initialization is still INITIALIZING until IDS_READY)
        this._setUsbState(USB_STATES.CONNECTED, {
          baudRate: this.baudRate,
          portInfo: this.port.getInfo ? this.port.getInfo() : {},
        });

        this.keepReading = true;
        this._startReadLoop();

        // After UNO bootloader (~2.4s), probe STATUS if no protocol message arrived yet
        this._clearProbeTimer();
        this.statusProbeTimer = setTimeout(() => {
          if (this.port && this.isUsbConnected() && !this.hasReceivedProtocolMsg) {
            this._debug('No startup protocol message after 2.4s; probing STATUS...');
            this.sendCommand('STATUS').catch((err) => {
              this._debug('STATUS probe failed:', err.message);
            });
          }
        }, 2400);

        return true;
      } catch (err) {
        const friendly = this._formatSerialError(err);
        console.error('[ArduinoSerial] Connect failed:', err);
        await this._releaseReaderAndWriter();
        this.port = null;
        this._setUsbState(USB_STATES.ERROR, { reason: friendly });
        this.onError(friendly);
        return false;
      } finally {
        this.isConnecting = false;
      }
    }

    async _startReadLoop() {
      this._debug('Starting continuous serial read loop...');

      while (this.port && this.port.readable && this.keepReading) {
        let reader = null;
        try {
          reader = this.port.readable.getReader();
          this.reader = reader;

          while (this.keepReading) {
            const { value, done } = await reader.read();
            if (done) {
              this._debug('Readable stream reported done=true.');
              break;
            }
            if (value && value.length > 0) {
              const decoded = this.decoder.decode(value, { stream: true });
              if (decoded) {
                console.log('[ArduinoSerial RX chunk]', JSON.stringify(decoded));
                this._processIncomingChunk(decoded);
              }
            }
          }
        } catch (err) {
          if (!this.keepReading || this.isDisconnecting) {
            break;
          }
          console.error('[ArduinoSerial] Read loop error:', err);
          const friendly = this._formatSerialError(err);

          const isRecoverable =
            err && (err.name === 'BreakError' || err.name === 'FramingError' || err.name === 'BufferOverrunError');
          if (isRecoverable && this.port && this.port.readable) {
            this._debug(`Recoverable serial error (${err.name}), re-attaching reader...`);
            continue;
          }

          this._setUsbState(USB_STATES.ERROR, { reason: friendly });
          this.onError(friendly);
          await this.disconnect({ silentState: true });
          break;
        } finally {
          if (reader) {
            try {
              reader.releaseLock();
            } catch (_) {}
            if (this.reader === reader) {
              this.reader = null;
            }
          }
        }
      }

      this._debug('Serial read loop exited.');
    }

    _processIncomingChunk(chunk) {
      // Accumulate fragmented incoming chunks and split on newline characters
      this.readBuffer += chunk;
      const lines = this.readBuffer.split(/\r?\n/);
      this.readBuffer = lines.pop() ?? '';

      for (let i = 0; i < lines.length; i++) {
        const cleaned = lines[i]
          .replace(/[\r\0]/g, '')
          .trim()
          .toUpperCase();

        if (!cleaned) continue;

        const now = new Date();
        console.log('[ArduinoSerial RX line]', cleaned);

        if (VALID_PROTOCOL_MESSAGES.has(cleaned)) {
          this.hasReceivedProtocolMsg = true;
          this._clearProbeTimer();
          this.onMessage(cleaned, now);
        } else {
          this.onUnknownMessage(cleaned, now);
        }
      }
    }

    async sendCommand(command) {
      if (!this.port || !this.port.writable || !this.isUsbConnected()) {
        throw new Error('Arduino is not connected. Connect via USB first.');
      }

      const clean = String(command || '').trim().toUpperCase();
      if (!clean) {
        throw new Error('Cannot send an empty command.');
      }

      const writer = this.port.writable.getWriter();
      this.writer = writer;
      try {
        const payload = this.encoder.encode(`${clean}\n`);
        await writer.write(payload);
        console.log('[ArduinoSerial TX]', clean);
        return clean;
      } finally {
        try {
          writer.releaseLock();
        } catch (_) {}
        if (this.writer === writer) {
          this.writer = null;
        }
      }
    }

    async disconnect(options = {}) {
      if (this.isDisconnecting) return;
      this.isDisconnecting = true;
      this.keepReading = false;
      this._clearProbeTimer();

      try {
        await this._releaseReaderAndWriter();
        if (this.port) {
          try {
            await this.port.close();
            this._debug('Serial port closed cleanly.');
          } catch (closeErr) {
            this._debug('Port close ignored (may already be closed):', closeErr.message);
          }
        }
      } finally {
        this.port = null;
        this.readBuffer = '';
        this.hasReceivedProtocolMsg = false;
        this.isDisconnecting = false;
        if (!options.silentState) {
          this._setUsbState(USB_STATES.DISCONNECTED, {
            reason: options.reason || 'Disconnected by user',
          });
        }
      }
    }

    async _releaseReaderAndWriter() {
      if (this.reader) {
        try {
          await this.reader.cancel();
        } catch (_) {}
        try {
          this.reader.releaseLock();
        } catch (_) {}
        this.reader = null;
      }

      if (this.writer) {
        try {
          await this.writer.abort();
        } catch (_) {}
        try {
          this.writer.releaseLock();
        } catch (_) {}
        this.writer = null;
      }
    }

    async _handleHardwareDisconnect(event) {
      if (this.port && event && event.target === this.port) {
        const msg = 'Arduino USB cable was disconnected physically.';
        console.warn('[ArduinoSerial]', msg);
        this.onError(msg);
        await this.disconnect({ reason: msg });
      }
    }

    _formatSerialError(err) {
      if (!err) return 'Unknown serial connection error.';
      if (err.name === 'NotFoundError') {
        return 'No serial port selected. Please pick your Arduino UNO port in the browser prompt.';
      }
      if (err.name === 'SecurityError') {
        return 'Serial permission denied by browser.';
      }
      if (err.name === 'InvalidStateError' || err.name === 'NetworkError') {
        return 'Unable to open serial port. Close Arduino IDE Serial Monitor or any other app using this COM port and retry.';
      }
      return err.message || String(err);
    }

    destroy() {
      if (this.isSupported()) {
        navigator.serial.removeEventListener('disconnect', this._handleHardwareDisconnect);
      }
      this.disconnect({ silentState: true });
    }
  }

  global.ArduinoSerialManager = ArduinoSerialManager;
  global.ARDUINO_USB_STATES = USB_STATES;
})(window);
