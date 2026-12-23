/* =========================================================
   HOME SECURITY SYSTEM — INTERACTIVE CONTROLLER
   ========================================================= */

(function () {
  'use strict';

  /* -------------------------------------------------------
     1. ANIMATED PRELOADER CONTROLLER
     ------------------------------------------------------- */
  const preloader = document.getElementById('preloader');
  const progressBar = document.getElementById('loader-progress-bar');
  const percentEl = document.getElementById('loader-percent');
  const statusEl = document.getElementById('loader-status-text');
  const skipBtn = document.getElementById('loader-skip-btn');
  const replayBtn = document.getElementById('replay-loader-btn');

  const bootSteps = [
    { at: 0, text: 'INITIALIZING ARDUINO UNO CORE...' },
    { at: 28, text: 'CALIBRATING IR SENSOR ARRAY...' },
    { at: 60, text: 'ESTABLISHING REAL-TIME TELEMETRY...' },
    { at: 88, text: 'SYSTEM ARMED & SECURED' },
  ];

  let loaderTimer = null;

  function finishLoader() {
    if (loaderTimer) {
      clearInterval(loaderTimer);
      loaderTimer = null;
    }
    if (progressBar) progressBar.style.width = '100%';
    if (percentEl) percentEl.textContent = '100%';
    if (statusEl) statusEl.textContent = 'SYSTEM ARMED & SECURED';

    setTimeout(() => {
      preloader?.classList.add('is-done');
      document.body.classList.remove('is-loading');
      document.body.classList.add('is-ready');
      if (window.HSS2D && window.HSS2D.loaderCtrl) {
        window.HSS2D.loaderCtrl.stop();
      }
    }, 240);
  }

  function runLoader() {
    if (!preloader) {
      document.body.classList.remove('is-loading');
      document.body.classList.add('is-ready');
      return;
    }

    document.body.classList.add('is-loading');
    document.body.classList.remove('is-ready');
    preloader.classList.remove('is-done');

    if (window.HSS2D && window.HSS2D.loaderCtrl) {
      window.HSS2D.loaderCtrl.restart();
    }

    let pct = 0;
    if (progressBar) progressBar.style.width = '0%';
    if (percentEl) percentEl.textContent = '0%';

    loaderTimer = setInterval(() => {
      pct += Math.floor(Math.random() * 6) + 3;
      if (pct >= 100) {
        pct = 100;
        finishLoader();
        return;
      }

      if (progressBar) progressBar.style.width = pct + '%';
      if (percentEl) percentEl.textContent = pct + '%';

      for (let i = bootSteps.length - 1; i >= 0; i--) {
        if (pct >= bootSteps[i].at) {
          if (statusEl) statusEl.textContent = bootSteps[i].text;
          break;
        }
      }
    }, 55);
  }

  skipBtn?.addEventListener('click', finishLoader);
  replayBtn?.addEventListener('click', runLoader);
  runLoader();

  /* -------------------------------------------------------
     2. NAVIGATION & MOBILE DRAWER
     ------------------------------------------------------- */
  const navToggle = document.getElementById('nav-toggle');
  const navLinks = document.getElementById('nav-links');
  const allNavLinks = document.querySelectorAll('.nav-link[data-section]');

  navToggle?.addEventListener('click', () => {
    const isOpen = navLinks.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(isOpen));
  });

  allNavLinks.forEach((link) => {
    link.addEventListener('click', () => {
      navLinks?.classList.remove('open');
      navToggle?.setAttribute('aria-expanded', 'false');
    });
  });

  // Scroll Spy for Active Nav Pill
  const sectionMap = ['home', 'projects', 'about', 'technologies']
    .map((id) => ({ id, el: document.getElementById(id) }))
    .filter((item) => item.el);

  function updateActiveNav() {
    const scrollPos = window.scrollY + 180;
    let current = 'home';
    sectionMap.forEach(({ id, el }) => {
      if (el.offsetTop <= scrollPos) current = id;
    });
    allNavLinks.forEach((link) => {
      const target = link.getAttribute('data-section');
      link.classList.toggle('active', target === current);
    });
  }
  window.addEventListener('scroll', updateActiveNav, { passive: true });

  /* -------------------------------------------------------
     3. SCROLL REVEAL OBSERVER
     ------------------------------------------------------- */
  const revealEls = document.querySelectorAll('.scroll-reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('in-view'));
  }

  /* -------------------------------------------------------
     4. TECHNOLOGIES USED INTERACTIVE TOOLTIP BAR
     ------------------------------------------------------- */
  const techBadges = document.querySelectorAll('.tech-badge');
  const techTooltipBar = document.getElementById('tech-tooltip-bar');
  const defaultTechHint = 'Hover a technology to inspect its role in the architecture.';

  techBadges.forEach((badge) => {
    const showRole = () => {
      if (!techTooltipBar) return;
      const name = badge.getAttribute('data-tech');
      const role = badge.getAttribute('data-role');
      techTooltipBar.textContent = `${name}: ${role}`;
      techTooltipBar.classList.add('active');
    };
    const hideRole = () => {
      if (!techTooltipBar) return;
      techTooltipBar.textContent = defaultTechHint;
      techTooltipBar.classList.remove('active');
    };
    badge.addEventListener('mouseenter', showRole);
    badge.addEventListener('focus', showRole);
    badge.addEventListener('mouseleave', hideRole);
  });

  /* -------------------------------------------------------
     5. MODALS CONTROLLER
     ------------------------------------------------------- */
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.hidden = true;
    });
    if (!document.body.classList.contains('is-loading')) {
      document.body.style.overflow = '';
    }
  }

  document.querySelectorAll('[data-open-modal]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      const targetId = trigger.getAttribute('data-open-modal');
      if (targetId) {
        e.preventDefault();
        openModal(targetId);
      }
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  /* -------------------------------------------------------
     6. INTERACTIVE IDS MONITORING & 3D HARDWARE SYNC
     ------------------------------------------------------- */
  const quickTriggerBtn = document.getElementById('quick-intrusion-toggle');
  const quickTriggerLabel = document.getElementById('quick-trigger-label');
  const mainStatusPill = document.getElementById('main-status-pill');
  const mainStatusLabel = document.getElementById('main-status-label');

  const modalTriggerBtn = document.getElementById('modal-trigger-intrusion');
  const modalResetBtn = document.getElementById('modal-reset-safe');
  const camFeedBox = document.getElementById('cam-feed-box');
  const camStateTag = document.getElementById('cam-state-tag');
  const camClock = document.getElementById('cam-clock');
  const modalGreenLed = document.getElementById('modal-green-led');
  const modalRedLed = document.getElementById('modal-red-led');
  const greenLedState = document.getElementById('green-led-state');
  const redLedState = document.getElementById('red-led-state');
  const buzzerState = document.getElementById('buzzer-state');
  const buzzerSoundToggle = document.getElementById('buzzer-sound-toggle');
  const serialLog = document.getElementById('serial-log');

  let isIntrusion = false;
  let audioCtx = null;
  let beepInterval = null;

  function timeStamp() {
    return new Date().toLocaleTimeString('en-GB', { hour12: false });
  }

  function appendSerial(msg, cls = '') {
    if (!serialLog) return;
    const line = document.createElement('div');
    if (cls) line.className = cls;
    line.textContent = `[${timeStamp()}] ${msg}`;
    serialLog.appendChild(line);
    serialLog.scrollTop = serialLog.scrollHeight;
  }

  // Initial Serial Boot Lines
  appendSerial('Arduino UNO connected on COM3 @ 9600 baud.');
  appendSerial('IR Sensor (D2) calibrated -> AREA CLEAR.');
  appendSerial('Green LED (D7) HIGH | Red LED (D8) LOW.');

  // Live Clock in Camera HUD
  setInterval(() => {
    if (camClock) camClock.textContent = timeStamp();
  }, 1000);

  function playPiezoBeep() {
    if (!buzzerSoundToggle || !buzzerSoundToggle.checked) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx) audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2400, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.19);
    } catch (_) {
      // Ignore audio block if browser prevents autoplay
    }
  }

  function setIntrusionState(active) {
    isIntrusion = Boolean(active);

    // Sync 3D Arduino Scene
    if (window.HSS3D && typeof window.HSS3D.setIntrusionMode === 'function') {
      window.HSS3D.setIntrusionMode(isIntrusion);
    }

    // Sync Main Card UI
    mainStatusPill?.classList.toggle('is-alert', isIntrusion);
    if (mainStatusLabel) {
      mainStatusLabel.textContent = isIntrusion ? 'INTRUSION DETECTED!' : 'Real-Time Monitoring';
    }
    quickTriggerBtn?.classList.toggle('active', isIntrusion);
    if (quickTriggerLabel) {
      quickTriggerLabel.textContent = isIntrusion ? 'Reset Safe Mode' : 'Test Intrusion';
    }

    // Sync Modal Console UI
    camFeedBox?.classList.toggle('is-intrusion', isIntrusion);
    if (camStateTag) {
      camStateTag.textContent = isIntrusion ? 'STATUS: INTRUSION ALERT!' : 'STATUS: SECURE';
      camStateTag.className = isIntrusion ? 'state-alert' : 'state-safe';
    }

    modalGreenLed?.classList.toggle('active', !isIntrusion);
    modalRedLed?.classList.toggle('active', isIntrusion);
    if (greenLedState) greenLedState.textContent = isIntrusion ? 'OFF • Overridden' : 'ON • Area Clear';
    if (redLedState) redLedState.textContent = isIntrusion ? 'FLASHING • Intruder!' : 'OFF • Standby';
    if (buzzerState) buzzerState.textContent = isIntrusion ? 'ACTIVE • 2.4kHz Alarm' : 'SILENT';

    if (beepInterval) {
      clearInterval(beepInterval);
      beepInterval = null;
    }

    if (isIntrusion) {
      appendSerial('ALERT: IR Sensor D2 tripped! Object detected.', 'log-alert');
      appendSerial('D8 Red LED HIGH | D9 Piezo Buzzer ACTIVE.', 'log-alert');
      appendSerial('POST /api/log_event.php -> MySQL row inserted.');
      appendSerial('Telegram Bot -> "⚠ INTRUSION DETECTED at Perimeter!" sent.', 'log-tg');
      playPiezoBeep();
      beepInterval = setInterval(playPiezoBeep, 550);
    } else {
      appendSerial('System disarmed -> Returning to monitoring mode.');
      appendSerial('D7 Green LED HIGH | D8 Red LED LOW | Buzzer OFF.');
    }
  }

  quickTriggerBtn?.addEventListener('click', () => setIntrusionState(!isIntrusion));
  modalTriggerBtn?.addEventListener('click', () => setIntrusionState(true));
  modalResetBtn?.addEventListener('click', () => setIntrusionState(false));

  /* -------------------------------------------------------
     7. CONTACT FORM HANDLER
     ------------------------------------------------------- */
  const contactForm = document.getElementById('contact-form');
  const contactFeedback = document.getElementById('contact-feedback');

  contactForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('contact-name')?.value.trim() || 'User';
    if (contactFeedback) {
      contactFeedback.hidden = false;
      contactFeedback.textContent = `Thank you, ${name}! Your security inquiry has been logged for Vigneshwaran J.`;
    }
    contactForm.reset();
  });
})();
