/* ============================================================================
 * CAMERA & ROLLING-BUFFER VIDEO RECORDER MODULE
 * Uses browser MediaDevices + MediaRecorder APIs.
 * Maintains staggered dual rolling pre-event buffers when idle so intrusion
 * clips include pre-event footage plus 10-15s of post-intrusion footage with
 * an intact WebM/MP4 header.
 * ============================================================================ */

(function (global) {
  'use strict';

  const RECORDING_STATES = Object.freeze({
    OFF: 'CAMERA OFF',
    READY: 'CAMERA READY',
    RECORDING: 'RECORDING',
    SAVED: 'VIDEO SAVED',
    UPLOADING: 'VIDEO UPLOAD IN PROGRESS',
    SENT: 'VIDEO SENT TO TELEGRAM',
    FAILED: 'VIDEO UPLOAD FAILED',
  });

  class CameraRecorderManager {
    constructor(options = {}) {
      this.videoEl = options.videoEl || null;
      this.onCameraStatusChange =
        typeof options.onCameraStatusChange === 'function' ? options.onCameraStatusChange : () => {};
      this.onRecordingStatusChange =
        typeof options.onRecordingStatusChange === 'function' ? options.onRecordingStatusChange : () => {};

      this.stream = null;
      this.cameraState = 'DISCONNECTED'; // DISCONNECTED | CONNECTED | DENIED | ERROR
      this.recordingState = RECORDING_STATES.OFF;

      this.mimeInfo = this._detectBestMimeType();
      this.preRollIntervalMs = 8000;
      this.postEventDurationMs = 12000; // 12s post-intrusion + 2-6s pre-roll (~14-18s total)

      this.buffers = { A: null, B: null };
      this.staggerTimer = null;
      this.cycleTimer = null;
      this.activeEventJob = null;
    }

    _detectBestMimeType() {
      if (typeof MediaRecorder === 'undefined') {
        return { mimeType: '', ext: 'webm' };
      }
      const candidates = [
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
        { mimeType: 'video/mp4', ext: 'mp4' },
      ];
      for (const c of candidates) {
        if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c.mimeType)) {
          return c;
        }
      }
      return { mimeType: '', ext: 'webm' };
    }

    isCameraActive() {
      return Boolean(
        this.stream &&
        this.stream.getVideoTracks().some((t) => t.readyState === 'live')
      );
    }

    setRecordingStatus(status, detail = '', downloadMeta = null) {
      this.recordingState = status;
      this.onRecordingStatusChange(status, detail, downloadMeta);
    }

    _setCameraStatus(status, detail = '') {
      this.cameraState = status;
      this.onCameraStatusChange(status, detail);
    }

    async startCamera({ enablePreRoll = true } = {}) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._setCameraStatus('ERROR', 'Camera API unavailable (use Chrome/Edge over localhost or HTTPS).');
        this.setRecordingStatus(RECORDING_STATES.FAILED, 'Camera API unavailable.');
        return { ok: false, reason: 'Camera API unavailable in this browser context.' };
      }

      if (this.isCameraActive()) {
        this._setCameraStatus('CONNECTED', 'Camera stream already active.');
        if (!this.activeEventJob) {
          this.setRecordingStatus(RECORDING_STATES.READY, 'Camera ready. Page and camera must remain active.');
        }
        return { ok: true };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });

        this.stream = stream;
        if (this.videoEl) {
          this.videoEl.srcObject = stream;
        }

        // Detect unexpected camera disconnect during idle or recording
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            console.warn('[Camera] Video track ended unexpectedly.');
            this._handleUnexpectedDisconnect();
          };
        }

        this._setCameraStatus('CONNECTED', 'Camera permission granted & stream live.');
        this.setRecordingStatus(
          RECORDING_STATES.READY,
          'Camera ready with rolling pre-event buffer. Keep this tab active.'
        );

        if (enablePreRoll && typeof MediaRecorder !== 'undefined') {
          this._startRollingBuffers();
        }

        return { ok: true };
      } catch (err) {
        const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        const reason = denied
          ? 'Camera permission denied by user.'
          : `Camera unavailable: ${err && err.message ? err.message : 'Unknown error'}`;
        this._setCameraStatus(denied ? 'DENIED' : 'ERROR', reason);
        this.setRecordingStatus(RECORDING_STATES.FAILED, reason);
        return { ok: false, reason };
      }
    }

    async testCamera() {
      const wasActive = this.isCameraActive();
      const res = await this.startCamera({ enablePreRoll: true });
      if (!res.ok) {
        return res;
      }
      return {
        ok: true,
        message: wasActive
          ? 'Camera test passed: live video stream and MediaRecorder are ready.'
          : 'Camera test passed: permission granted and live video stream started.',
      };
    }

    stopCamera() {
      this._stopRollingBuffers();
      if (this.activeEventJob && this.activeEventJob.abort) {
        this.activeEventJob.abort('Camera stopped by user.');
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
        this.stream = null;
      }
      if (this.videoEl) {
        this.videoEl.srcObject = null;
      }
      this._setCameraStatus('DISCONNECTED', 'Camera stopped by user.');
      this.setRecordingStatus(RECORDING_STATES.OFF, 'Camera stopped.');
    }

    _handleUnexpectedDisconnect() {
      this._stopRollingBuffers();
      if (this.activeEventJob && this.activeEventJob.abort) {
        this.activeEventJob.abort('Camera disconnected during recording.');
      }
      this.stream = null;
      if (this.videoEl) {
        this.videoEl.srcObject = null;
      }
      this._setCameraStatus('ERROR', 'Camera disconnected unexpectedly.');
      this.setRecordingStatus(RECORDING_STATES.FAILED, 'Camera disconnected during operation.');
    }

    // ------------------------------------------------------------------------
    // DUAL STAGGERED PRE-EVENT BUFFERING
    // ------------------------------------------------------------------------
    _createRecorderSlot(slotName) {
      if (!this.isCameraActive() || typeof MediaRecorder === 'undefined') return null;
      try {
        const opts = this.mimeInfo.mimeType ? { mimeType: this.mimeInfo.mimeType } : undefined;
        const recorder = opts ? new MediaRecorder(this.stream, opts) : new MediaRecorder(this.stream);
        const slot = {
          name: slotName,
          recorder,
          chunks: [],
          startedAt: Date.now(),
          promotedToEvent: false,
          onFinalize: null,
        };

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            slot.chunks.push(e.data);
          }
        };

        recorder.onstop = () => {
          if (slot.promotedToEvent && typeof slot.onFinalize === 'function') {
            slot.onFinalize(slot.chunks, recorder.mimeType || this.mimeInfo.mimeType || 'video/webm');
          }
          slot.chunks = [];
          if (this.buffers[slotName] === slot) {
            this.buffers[slotName] = null;
          }
        };

        recorder.start(1000);
        this.buffers[slotName] = slot;
        return slot;
      } catch (err) {
        console.warn(`[Camera] Failed starting pre-roll slot ${slotName}:`, err);
        return null;
      }
    }

    _stopSlot(slotName) {
      const slot = this.buffers[slotName];
      if (!slot) return;
      slot.promotedToEvent = false;
      if (slot.recorder && slot.recorder.state === 'recording') {
        try {
          slot.recorder.stop();
        } catch (_) {}
      }
      this.buffers[slotName] = null;
    }

    _startRollingBuffers() {
      this._stopRollingBuffers();
      if (!this.isCameraActive() || this.activeEventJob) return;

      this._createRecorderSlot('A');
      this.staggerTimer = setTimeout(() => {
        if (!this.activeEventJob && this.isCameraActive()) {
          this._createRecorderSlot('B');
        }
      }, this.preRollIntervalMs / 2);

      this.cycleTimer = setInterval(() => {
        if (this.activeEventJob || !this.isCameraActive()) return;
        const now = Date.now();
        ['A', 'B'].forEach((name) => {
          const slot = this.buffers[name];
          if (!slot || now - slot.startedAt >= this.preRollIntervalMs) {
            this._stopSlot(name);
            this._createRecorderSlot(name);
          }
        });
      }, 2000);
    }

    _stopRollingBuffers() {
      if (this.staggerTimer) {
        clearTimeout(this.staggerTimer);
        this.staggerTimer = null;
      }
      if (this.cycleTimer) {
        clearInterval(this.cycleTimer);
        this.cycleTimer = null;
      }
      this._stopSlot('A');
      this._stopSlot('B');
    }

    _pickBestPreRollSlot() {
      const now = Date.now();
      const candidates = [this.buffers.A, this.buffers.B].filter(
        (s) => s && s.recorder && s.recorder.state === 'recording'
      );
      if (candidates.length === 0) return null;
      // Prefer the slot with 2s-6s of pre-event footage already buffered
      candidates.sort((a, b) => (now - b.startedAt) - (now - a.startedAt));
      return candidates[0];
    }

    // ------------------------------------------------------------------------
    // INTRUSION EVENT RECORDING
    // ------------------------------------------------------------------------
    async recordIntrusionEvent({ eventId, istStamp, tryAutoStart = false } = {}) {
      if (this.activeEventJob) {
        return { ok: false, reason: 'An intrusion recording is already in progress.' };
      }

      if (!this.isCameraActive() && tryAutoStart) {
        const startRes = await this.startCamera({ enablePreRoll: false });
        if (!startRes.ok) {
          return { ok: false, reason: startRes.reason };
        }
      }

      if (!this.isCameraActive() || typeof MediaRecorder === 'undefined') {
        const reason = 'Camera stream is inactive or permission was not granted.';
        this.setRecordingStatus(RECORDING_STATES.FAILED, reason);
        return { ok: false, reason };
      }

      if (this.staggerTimer) {
        clearTimeout(this.staggerTimer);
        this.staggerTimer = null;
      }
      if (this.cycleTimer) {
        clearInterval(this.cycleTimer);
        this.cycleTimer = null;
      }

      const chosen = this._pickBestPreRollSlot();
      const otherName = chosen ? (chosen.name === 'A' ? 'B' : 'A') : 'B';
      this._stopSlot(otherName);

      const slot = chosen || this._createRecorderSlot('A');
      if (!slot || !slot.recorder) {
        const reason = 'MediaRecorder failed to initialize.';
        this.setRecordingStatus(RECORDING_STATES.FAILED, reason);
        return { ok: false, reason };
      }

      const preRollSeconds = Math.max(0, ((Date.now() - slot.startedAt) / 1000)).toFixed(1);
      this.setRecordingStatus(
        RECORDING_STATES.RECORDING,
        `Recording ${eventId} (${preRollSeconds}s pre-event + ${(this.postEventDurationMs / 1000).toFixed(0)}s intrusion footage)...`
      );

      return new Promise((resolve) => {
        let finished = false;
        let stopTimer = null;

        const finishWithError = (reason) => {
          if (finished) return;
          finished = true;
          if (stopTimer) clearTimeout(stopTimer);
          this.activeEventJob = null;
          this.setRecordingStatus(RECORDING_STATES.FAILED, reason);
          if (this.isCameraActive()) {
            this._startRollingBuffers();
          }
          resolve({ ok: false, reason });
        };

        this.activeEventJob = {
          eventId,
          abort: (reason) => {
            slot.promotedToEvent = false;
            if (slot.recorder.state === 'recording') {
              try {
                slot.recorder.stop();
              } catch (_) {}
            }
            finishWithError(reason || 'Recording aborted.');
          },
          stopEarly: () => {
            if (slot.recorder.state === 'recording') {
              try {
                slot.recorder.stop();
              } catch (_) {}
            }
          },
        };

        slot.promotedToEvent = true;
        slot.onFinalize = (chunks, mimeType) => {
          if (finished) return;
          finished = true;
          if (stopTimer) clearTimeout(stopTimer);
          this.activeEventJob = null;

          if (!chunks || chunks.length === 0) {
            this.setRecordingStatus(RECORDING_STATES.FAILED, 'Recorded video contained no frames.');
            if (this.isCameraActive()) this._startRollingBuffers();
            resolve({ ok: false, reason: 'Recorded video buffer was empty.' });
            return;
          }

          const cleanMime = (mimeType || 'video/webm').split(';')[0];
          const ext = cleanMime.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: cleanMime });
          const safeEvent = String(eventId || 'EVT').replace(/[^A-Za-z0-9_-]/g, '');
          const safeStamp = String(istStamp || Date.now()).replace(/[^A-Za-z0-9_-]/g, '');
          const filename = `ids_${safeEvent}_${safeStamp}.${ext}`;
          const previewUrl = URL.createObjectURL(blob);

          this.setRecordingStatus(
            RECORDING_STATES.SAVED,
            `Video saved (${Math.round(blob.size / 1024)} KB, ${filename}).`,
            { url: previewUrl, filename, size: blob.size }
          );

          if (this.isCameraActive()) {
            this._startRollingBuffers();
          }

          resolve({
            ok: true,
            blob,
            filename,
            mimeType: cleanMime,
            previewUrl,
          });
        };

        slot.recorder.onerror = () => {
          finishWithError('Camera recorder encountered a media stream error.');
        };

        stopTimer = setTimeout(() => {
          if (slot.recorder && slot.recorder.state === 'recording') {
            try {
              slot.recorder.stop();
            } catch (err) {
              finishWithError('Failed to finalize video recording.');
            }
          }
        }, this.postEventDurationMs);
      });
    }

    resetActiveWorkflow() {
      if (this.isCameraActive() && !this.activeEventJob) {
        this.setRecordingStatus(
          RECORDING_STATES.READY,
          'System secure. Camera ready with rolling pre-event buffer.'
        );
      }
    }
  }

  global.CameraRecorderManager = CameraRecorderManager;
  global.HSS_RECORDING_STATES = RECORDING_STATES;
})(window);
