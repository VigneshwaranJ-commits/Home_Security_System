/* ============================================================================
 * TELEGRAM NOTIFICATION CLIENT MODULE
 * Communicates strictly with the server-side PHP endpoint (no bot token in JS).
 * Supports configuration checks, TEST TELEGRAM, IST caption formatting,
 * multipart video upload, and duplicate Event ID guards.
 * ============================================================================ */

(function (global) {
  'use strict';

  class TelegramAlertManager {
    constructor(options = {}) {
      this.endpoint = options.endpoint || 'backend/api/telegram_alert.php';
      this.configured = false;
      this.sentEventIds = new Set();
      this.inFlightEventIds = new Set();
    }

    async checkConfiguration() {
      try {
        const res = await fetch(this.endpoint, {
          method: 'GET',
          headers: { 'X-HSS-Client': 'ids-dashboard' },
        });
        const data = await res.json();
        this.configured = Boolean(data && data.configured);
        return {
          ok: res.ok && Boolean(data.ok),
          configured: this.configured,
          message: (data && data.message) || 'Configuration status checked.',
        };
      } catch (_) {
        this.configured = false;
        return {
          ok: false,
          configured: false,
          message: 'PHP backend unreachable. Start a PHP server (e.g. XAMPP or php -S) for Telegram alerts.',
        };
      }
    }

    buildIntrusionCaption({ eventId, istDate, istTime, hasVideo, videoNote }) {
      const footageLine = hasVideo
        ? '🎥 Recorded CCTV Footage: Attached'
        : `🎥 Recorded CCTV Footage: Unavailable (${videoNote || 'Camera inactive'})`;

      return [
        '🚨 HOME SECURITY ALERT',
        '',
        'INTRUSION DETECTED!',
        '',
        `📅 Date: ${istDate}`,
        `🕒 Time: ${istTime} IST`,
        '',
        '🏠 System: Home Security System',
        '🔌 Device: Arduino UNO',
        '📡 Sensor: IR Obstacle Sensor',
        '⚠️ Status: Unauthorized movement detected.',
        '',
        footageLine,
        '',
        `Event ID: ${eventId}`,
      ].join('\n');
    }

    async sendTestAlert({ istDate, istTime }) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, message: 'No internet connection detected in browser.' };
      }

      const message = [
        '🔔 HOME SECURITY TEST ALERT',
        '',
        'Telegram notification channel is working.',
        `📅 Date: ${istDate}`,
        `🕒 Time: ${istTime} IST`,
        '🏠 System: Home Security System',
        '🔌 Device: Arduino UNO',
      ].join('\n');

      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-HSS-Client': 'ids-dashboard',
          },
          body: JSON.stringify({
            action: 'test',
            event_id: `TEST-${Date.now()}`,
            message,
          }),
        });
        const data = await res.json();
        return {
          ok: Boolean(res.ok && data && data.ok),
          configured: Boolean(data && data.configured),
          message: (data && data.message) || `Server responded with HTTP ${res.status}`,
        };
      } catch (err) {
        return {
          ok: false,
          message: 'Failed to reach PHP Telegram endpoint. Check PHP server and internet connection.',
        };
      }
    }

    async sendIntrusionAlert({ eventId, istDate, istTime, videoBlob, filename, videoNote }) {
      if (!eventId) {
        return { ok: false, videoSent: false, message: 'Missing Event ID for Telegram alert.' };
      }
      if (this.sentEventIds.has(eventId) || this.inFlightEventIds.has(eventId)) {
        return {
          ok: false,
          duplicate: true,
          videoSent: false,
          message: `Duplicate Telegram alert prevented for ${eventId}.`,
        };
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          ok: false,
          videoSent: false,
          message: 'Internet connection unavailable. Could not send Telegram alert.',
        };
      }

      const hasVideo = Boolean(videoBlob && videoBlob.size > 0);
      const caption = this.buildIntrusionCaption({
        eventId,
        istDate,
        istTime,
        hasVideo,
        videoNote,
      });

      const form = new FormData();
      form.append('action', 'intrusion');
      form.append('event_id', eventId);
      form.append('ist_date', istDate);
      form.append('ist_time', istTime);
      form.append('message', caption);

      if (hasVideo) {
        form.append('video', videoBlob, filename || `ids_${eventId}.webm`);
      }

      this.inFlightEventIds.add(eventId);
      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: { 'X-HSS-Client': 'ids-dashboard' },
          body: form,
        });

        let data = {};
        try {
          data = await res.json();
        } catch (_) {}

        const ok = Boolean(res.ok && data && data.ok);
        const videoSent = Boolean(data && data.video_sent);
        if (ok || data.text_fallback_sent) {
          this.sentEventIds.add(eventId);
        }

        return {
          ok,
          videoSent,
          textFallbackSent: Boolean(data && data.text_fallback_sent),
          configured: Boolean(data && data.configured),
          message: (data && data.message) || `Upload failed with HTTP ${res.status}`,
        };
      } catch (_) {
        return {
          ok: false,
          videoSent: false,
          message: 'Network or PHP server error while uploading intrusion alert to Telegram.',
        };
      } finally {
        this.inFlightEventIds.delete(eventId);
      }
    }
  }

  global.TelegramAlertManager = TelegramAlertManager;
})(window);
