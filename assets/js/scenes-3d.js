/* =========================================================
   3D THREE.JS SCENES ENGINE
   1) Hero 3D Holographic Shield + 3D Interactive CCTV Camera
   2) Project 01 3D Arduino UNO + Breadboard + LEDs + Buzzer
   ========================================================= */

(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    console.warn('Three.js not loaded; skipping 3D scenes.');
    return;
  }

  const mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
  window.addEventListener('mousemove', (e) => {
    mouse.targetX = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.targetY = -(e.clientY / window.innerHeight) * 2 + 1;
  });

  /* -------------------------------------------------------
     SCENE 1: HERO 3D HOLOGRAPHIC SHIELD + 3D CCTV CAMERA
     ------------------------------------------------------- */
  function initHero3D() {
    const container = document.getElementById('hero-3d-stage');
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 610;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0, 12);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(renderer.domElement);

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambient);

    const keyLight = new THREE.PointLight(0xffb020, 2.8, 30);
    keyLight.position.set(3, 2, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffe082, 1.3);
    rimLight.position.set(-4, 5, 6);
    scene.add(rimLight);

    // ---- 1A. HOLOGRAPHIC 3D SHIELD GROUP ----
    const shieldGroup = new THREE.Group();
    scene.add(shieldGroup);

    // Create Shield Outline Shape
    function createShieldShape(scale) {
      const s = new THREE.Shape();
      s.moveTo(0, 1.75 * scale);
      s.lineTo(1.38 * scale, 1.22 * scale);
      s.quadraticCurveTo(1.42 * scale, -0.35 * scale, 0, -1.78 * scale);
      s.quadraticCurveTo(-1.42 * scale, -0.35 * scale, -1.38 * scale, 1.22 * scale);
      s.closePath();
      return s;
    }

    // Outer Glowing Gold Rim (Extruded frame with inner cutout)
    const outerShape = createShieldShape(1.0);
    const innerHole = createShieldShape(0.87);
    outerShape.holes.push(innerHole);

    const rimGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    rimGeo.center();

    const goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xffb830,
      emissive: 0xff8c00,
      emissiveIntensity: 0.85,
      metalness: 0.55,
      roughness: 0.22,
    });
    const shieldRimMesh = new THREE.Mesh(rimGeo, goldRimMat);
    shieldGroup.add(shieldRimMesh);

    // Inner Translucent Amber Glass Plate
    const plateShape = createShieldShape(0.87);
    const plateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: 0.06, bevelEnabled: false });
    plateGeo.center();
    const plateMat = new THREE.MeshPhysicalMaterial({
      color: 0xffa726,
      emissive: 0xff7b00,
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0.24,
      roughness: 0.15,
      metalness: 0.1,
    });
    const plateMesh = new THREE.Mesh(plateGeo, plateMat);
    plateMesh.position.z = -0.02;
    shieldGroup.add(plateMesh);

    // 3D House Silhouette inside Shield
    const houseShape = new THREE.Shape();
    houseShape.moveTo(0, 0.72);
    houseShape.lineTo(0.74, 0.12);
    houseShape.lineTo(0.55, 0.12);
    houseShape.lineTo(0.55, -0.58);
    houseShape.lineTo(-0.55, -0.58);
    houseShape.lineTo(-0.55, 0.12);
    houseShape.lineTo(-0.74, 0.12);
    houseShape.closePath();

    const houseGeo = new THREE.ExtrudeGeometry(houseShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    houseGeo.center();
    const houseMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffd54f,
      emissiveIntensity: 0.32,
      roughness: 0.25,
      metalness: 0.2,
    });
    const houseMesh = new THREE.Mesh(houseGeo, houseMat);
    houseMesh.position.set(0, -0.03, 0.12);
    shieldGroup.add(houseMesh);

    // Padlock Cutout/Overlay on House
    const lockBodyGeo = new THREE.BoxGeometry(0.36, 0.32, 0.08);
    const darkLockMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.4, metalness: 0.6 });
    const lockBody = new THREE.Mesh(lockBodyGeo, darkLockMat);
    lockBody.position.set(0, -0.22, 0.22);
    shieldGroup.add(lockBody);

    const shackleGeo = new THREE.TorusGeometry(0.11, 0.032, 10, 24, Math.PI);
    const shackleMesh = new THREE.Mesh(shackleGeo, darkLockMat);
    shackleMesh.position.set(0, -0.05, 0.22);
    shieldGroup.add(shackleMesh);

    // Holographic Concentric Radar Rings around Shield
    const holoRingsGroup = new THREE.Group();
    shieldGroup.add(holoRingsGroup);

    const ringSpecs = [
      { r: 2.02, tube: 0.016, opacity: 0.65, speedZ: 0.25, tiltX: 0.18, tiltY: -0.1 },
      { r: 2.28, tube: 0.012, opacity: 0.42, speedZ: -0.18, tiltX: -0.24, tiltY: 0.2 },
      { r: 2.52, tube: 0.01, opacity: 0.28, speedZ: 0.12, tiltX: 0.1, tiltY: 0.26 },
    ];

    const holoRings = ringSpecs.map((spec) => {
      const geo = new THREE.TorusGeometry(spec.r, spec.tube, 12, 72);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb020,
        transparent: true,
        opacity: spec.opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = spec.tiltX;
      mesh.rotation.y = spec.tiltY;
      holoRingsGroup.add(mesh);
      return { mesh, spec };
    });

    // Segmented HUD Arcs + Orbiting Nodes
    const orbitGroup = new THREE.Group();
    shieldGroup.add(orbitGroup);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 12, 12),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffd54f : 0xff8c00 })
      );
      dot.position.set(Math.cos(angle) * 2.15, Math.sin(angle) * 2.15, 0.05);
      orbitGroup.add(dot);
    }

    // ---- 1B. TOP-RIGHT 3D CCTV SECURITY CAMERA ----
    const cctvGroup = new THREE.Group();
    scene.add(cctvGroup);

    const camBodyGroup = new THREE.Group();
    cctvGroup.add(camBodyGroup);

    // Mount Arm
    const armMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.6, roughness: 0.3 })
    );
    armMesh.rotation.z = Math.PI / 3;
    armMesh.position.set(0.42, 0.38, -0.2);
    cctvGroup.add(armMesh);

    // Dome / Bullet Camera Shell
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.45, roughness: 0.25 });
    const shellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.88, 24), shellMat);
    shellMesh.rotation.x = Math.PI / 2;
    camBodyGroup.add(shellMesh);

    // Dark Visor / Front Bezel
    const bezelMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.37, 0.37, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.7, roughness: 0.3 })
    );
    bezelMesh.rotation.x = Math.PI / 2;
    bezelMesh.position.z = 0.44;
    camBodyGroup.add(bezelMesh);

    // Glowing Amber Camera Lens Ring
    const lensRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.025, 12, 32),
      new THREE.MeshBasicMaterial({ color: 0xffb020 })
    );
    lensRing.position.z = 0.51;
    camBodyGroup.add(lensRing);

    // Inner Dark Glass Lens
    const lensGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x05070a, metalness: 0.9, roughness: 0.1 })
    );
    lensGlass.position.z = 0.512;
    camBodyGroup.add(lensGlass);

    // Blinking Red REC LED
    const recLedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), recLedMat);
    recLed.position.set(0.22, 0.18, 0.51);
    camBodyGroup.add(recLed);

    // Volumetric Amber Scanning Cone
    const scanConeGeo = new THREE.ConeGeometry(1.15, 3.6, 32, 1, true);
    scanConeGeo.translate(0, -1.8, 0);
    scanConeGeo.rotateX(-Math.PI / 2);
    const scanConeMat = new THREE.MeshBasicMaterial({
      color: 0xffb020,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const scanCone = new THREE.Mesh(scanConeGeo, scanConeMat);
    scanCone.position.z = 0.52;
    camBodyGroup.add(scanCone);

    function positionHero3DObjects() {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 610;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);

      const vH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.position.z;
      const vW = vH * camera.aspect;

      // Position Shield cleanly on right half over the smart home
      if (w < 768) {
        shieldGroup.position.set(0, -0.3, 0);
        shieldGroup.scale.setScalar(0.68);
        cctvGroup.visible = false;
      } else {
        shieldGroup.position.set(vW * 0.27, -0.15, 0);
        shieldGroup.scale.setScalar(w < 1100 ? 0.85 : 1.0);
        cctvGroup.visible = true;
        cctvGroup.position.set(vW * 0.43, vH * 0.34, 1.0);
        cctvGroup.scale.setScalar(w < 1100 ? 0.82 : 0.96);
      }
    }

    positionHero3DObjects();
    window.addEventListener('resize', positionHero3DObjects);

    const clock = new THREE.Clock();
    function animate() {
      const t = clock.getElapsedTime();
      mouse.x += (mouse.targetX - mouse.x) * 0.06;
      mouse.y += (mouse.targetY - mouse.y) * 0.06;

      // Shield Gentle 3D Float & Interactive Parallax Rotation
      shieldGroup.rotation.y = Math.sin(t * 0.7) * 0.14 + mouse.x * 0.22;
      shieldGroup.rotation.x = Math.cos(t * 0.5) * 0.06 + mouse.y * 0.14;
      shieldGroup.position.y = -0.15 + Math.sin(t * 1.4) * 0.08;

      holoRings.forEach(({ mesh, spec }) => {
        mesh.rotation.z += spec.speedZ * 0.015;
      });
      orbitGroup.rotation.z = t * 0.35;

      // CCTV Camera smooth scanning + slight cursor tracking
      camBodyGroup.rotation.y = -0.58 + Math.sin(t * 0.55) * 0.22 + mouse.x * 0.18;
      camBodyGroup.rotation.x = 0.28 - mouse.y * 0.14;
      recLed.visible = Math.floor(t * 2) % 2 === 0;
      scanConeMat.opacity = 0.065 + 0.03 * Math.sin(t * 2.2);

      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    }

    animate();
  }

  /* -------------------------------------------------------
     SCENE 2: PROJECT 01 — 3D ARDUINO UNO + BREADBOARD + LEDs
     ------------------------------------------------------- */
  function initArduino3D() {
    const container = document.getElementById('arduino-3d-stage');
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || 520;
    const height = container.clientHeight || 320;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0.2, 4.3, 7.6);
    camera.lookAt(0, 0.15, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.78));
    const topLight = new THREE.DirectionalLight(0xfff8e7, 1.35);
    topLight.position.set(3, 8, 5);
    scene.add(topLight);

    const rimAmber = new THREE.PointLight(0xffa726, 2.2, 14);
    rimAmber.position.set(0, -1.2, 2.5);
    scene.add(rimAmber);

    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    // ---- 2A. HOLOGRAPHIC GLOWING BASE RINGS ----
    const baseRingsGroup = new THREE.Group();
    baseRingsGroup.position.y = -0.36;
    assemblyGroup.add(baseRingsGroup);

    const baseRingMeshes = [
      { rx: 3.15, ry: 0.028, op: 0.72 },
      { rx: 2.75, ry: 0.018, op: 0.45 },
      { rx: 2.35, ry: 0.014, op: 0.3 },
    ].map((cfg, idx) => {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.rx, cfg.ry, 12, 80),
        new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: cfg.op })
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = idx * 0.03;
      baseRingsGroup.add(mesh);
      return mesh;
    });

    // ---- 2B. PROCEDURAL ARDUINO UNO SILKSCREEN TEXTURE ----
    function makeArduinoTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 384;
      const g = c.getContext('2d');

      // Arduino Signature Teal-Blue PCB
      g.fillStyle = '#006E82';
      g.fillRect(0, 0, 512, 384);

      // Subtle copper traces
      g.strokeStyle = 'rgba(0, 165, 190, 0.35)';
      g.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        g.beginPath();
        g.moveTo(70 + i * 28, 35);
        g.lineTo(70 + i * 28, 130);
        g.lineTo(95 + i * 24, 175);
        g.stroke();
      }

      // White Silkscreen Border & Labels
      g.strokeStyle = '#E6F7FA';
      g.lineWidth = 3;
      g.strokeRect(10, 10, 492, 364);

      // Infinity Logo & UNO Badge
      g.fillStyle = '#FFFFFF';
      g.font = 'bold 34px sans-serif';
      g.fillText('∞ UNO', 210, 105);
      g.font = 'bold 16px monospace';
      g.fillText('ARDUINO', 220, 132);
      g.font = '13px monospace';
      g.fillStyle = '#BEE9F0';
      g.fillText('DIGITAL (PWM~)', 210, 34);
      g.fillText('ANALOG IN', 310, 354);
      g.fillText('POWER', 135, 354);

      return new THREE.CanvasTexture(c);
    }

    // ---- 2C. ARDUINO UNO 3D BOARD (LEFT SIDE) ----
    const arduinoGroup = new THREE.Group();
    arduinoGroup.position.set(-1.38, 0, 0.1);
    assemblyGroup.add(arduinoGroup);

    const pcbMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 0.1, 1.95),
      new THREE.MeshStandardMaterial({
        map: makeArduinoTexture(),
        roughness: 0.42,
        metalness: 0.18,
      })
    );
    arduinoGroup.add(pcbMesh);

    // Silver USB-B Port
    const usbPort = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.36, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.85, roughness: 0.2 })
    );
    usbPort.position.set(-1.25, 0.22, -0.45);
    arduinoGroup.add(usbPort);

    // Black Barrel Power Jack
    const barrelJack = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.34, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 })
    );
    barrelJack.position.set(-1.22, 0.21, 0.58);
    arduinoGroup.add(barrelJack);

    // ATmega328P DIP Chip
    const mcuChip = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.14, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x171923, roughness: 0.5 })
    );
    mcuChip.position.set(0.32, 0.12, 0.42);
    arduinoGroup.add(mcuChip);

    // Silver Crystal Oscillator
    const crystal = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.1, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.9, roughness: 0.15 })
    );
    crystal.position.set(-0.48, 0.1, -0.04);
    arduinoGroup.add(crystal);

    // Female Pin Headers (Top & Bottom)
    const headerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
    const topHeader = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.18, 0.14), headerMat);
    topHeader.position.set(0.22, 0.14, -0.84);
    arduinoGroup.add(topHeader);

    const botHeader = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.18, 0.14), headerMat);
    botHeader.position.set(0.34, 0.14, 0.84);
    arduinoGroup.add(botHeader);

    // Onboard ON & TX LEDs
    const onboardOnLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.05, 0.05),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    onboardOnLed.position.set(0.76, 0.08, -0.25);
    arduinoGroup.add(onboardOnLed);

    const onboardTxMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    const onboardTxLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.05), onboardTxMat);
    onboardTxLed.position.set(-0.4, 0.08, -0.28);
    arduinoGroup.add(onboardTxLed);

    // ---- 2D. PROCEDURAL BREADBOARD TEXTURE & MESH (RIGHT SIDE) ----
    function makeBreadboardTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 384;
      const g = c.getContext('2d');

      g.fillStyle = '#F3F4F6';
      g.fillRect(0, 0, 512, 384);

      // Power rail stripes
      g.fillStyle = '#EF4444';
      g.fillRect(24, 20, 464, 4);
      g.fillRect(24, 344, 464, 4);
      g.fillStyle = '#2563EB';
      g.fillRect(24, 58, 464, 4);
      g.fillRect(24, 370, 464, 4);

      // Center ravine
      g.fillStyle = '#D1D5DB';
      g.fillRect(16, 184, 480, 16);

      // Pin holes
      g.fillStyle = '#1E293B';
      for (let col = 0; col < 24; col++) {
        const x = 32 + col * 19.5;
        // Top & bottom rails
        g.fillRect(x, 32, 6, 6);
        g.fillRect(x, 44, 6, 6);
        g.fillRect(x, 353, 6, 6);
        // Main 5-row blocks
        for (let r = 0; r < 5; r++) {
          g.fillRect(x, 82 + r * 19, 6, 6);
          g.fillRect(x, 222 + r * 19, 6, 6);
        }
      }

      return new THREE.CanvasTexture(c);
    }

    const breadboardGroup = new THREE.Group();
    breadboardGroup.position.set(1.42, 0, 0.08);
    assemblyGroup.add(breadboardGroup);

    const breadboardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.45, 0.2, 1.85),
      new THREE.MeshStandardMaterial({
        map: makeBreadboardTexture(),
        roughness: 0.45,
        metalness: 0.05,
      })
    );
    breadboardMesh.position.y = 0.05;
    breadboardGroup.add(breadboardMesh);

    // Helper: 3D LED Builder
    function buildLed(x, z, hexColor) {
      const ledGrp = new THREE.Group();
      ledGrp.position.set(x, 0.16, z);

      // Wire legs
      const legMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.85, roughness: 0.2 });
      const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 8), legMat);
      leg1.position.set(-0.04, 0.14, 0);
      const leg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 8), legMat);
      leg2.position.set(0.04, 0.14, 0);
      ledGrp.add(leg1, leg2);

      // Glowing Bulb Body + Dome
      const bulbMat = new THREE.MeshStandardMaterial({
        color: hexColor,
        emissive: hexColor,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.92,
        roughness: 0.15,
      });

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.18, 16), bulbMat);
      body.position.y = 0.34;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), bulbMat);
      dome.position.y = 0.43;
      ledGrp.add(body, dome);

      const light = new THREE.PointLight(hexColor, 1.2, 2.2);
      light.position.y = 0.45;
      ledGrp.add(light);

      breadboardGroup.add(ledGrp);
      return { ledGrp, bulbMat, light };
    }

    const redLed = buildLed(-0.35, -0.35, 0xef4444);
    const greenLed = buildLed(0.32, -0.35, 0x22c55e);

    // 3D Piezo Buzzer on Breadboard
    const buzzerGroup = new THREE.Group();
    buzzerGroup.position.set(0.55, 0.16, 0.25);
    breadboardGroup.add(buzzerGroup);

    const buzzerBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.22, 28),
      new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.45, metalness: 0.25 })
    );
    buzzerBody.position.y = 0.11;
    buzzerGroup.add(buzzerBody);

    const buzzerHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.23, 16),
      new THREE.MeshBasicMaterial({ color: 0x050507 })
    );
    buzzerHole.position.y = 0.11;
    buzzerGroup.add(buzzerHole);

    // Acoustic Alarm Wave Ring (visible in intrusion mode)
    const alarmWaveMat = new THREE.MeshBasicMaterial({
      color: 0xffb020,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const alarmWaveRing = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.31, 32), alarmWaveMat);
    alarmWaveRing.rotation.x = -Math.PI / 2;
    alarmWaveRing.position.y = 0.26;
    buzzerGroup.add(alarmWaveRing);

    // ---- 2E. CURVED 3D JUMPER WIRES + TRAVELING SIGNAL PULSES ----
    const wireSpecs = [
      { pts: [[-1.1, 0.22, -0.74], [-0.4, 0.95, -0.7], [0.5, 0.85, -0.5], [1.07, 0.2, -0.22]], color: 0xf59e0b },
      { pts: [[-0.9, 0.22, -0.74], [-0.2, 1.08, -0.62], [0.75, 0.96, -0.45], [1.74, 0.2, -0.22]], color: 0xef4444 },
      { pts: [[-0.7, 0.22, -0.74], [0.0, 0.82, -0.2], [0.95, 0.72, 0.1], [1.97, 0.2, 0.25]], color: 0x22c55e },
      { pts: [[-1.2, 0.2, 0.94], [-0.3, 0.48, 1.15], [0.8, 0.45, 0.95], [1.4, 0.2, 0.72]], color: 0x334155 },
    ];

    const wirePulses = [];
    wireSpecs.forEach((spec, i) => {
      const curve = new THREE.CatmullRomCurve3(spec.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      const wireGeo = new THREE.TubeGeometry(curve, 32, 0.024, 8, false);
      const wireMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.35, metalness: 0.1 });
      assemblyGroup.add(new THREE.Mesh(wireGeo, wireMat));

      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffd54f })
      );
      assemblyGroup.add(spark);
      wirePulses.push({ curve, spark, t: i * 0.25 });
    });

    // Interactive Drag-to-Orbit
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetRotY = -0.12;
    let targetRotX = 0.06;

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      isDragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      targetRotY = THREE.MathUtils.clamp(targetRotY + dx * 0.008, -0.9, 0.9);
      targetRotX = THREE.MathUtils.clamp(targetRotX + dy * 0.006, -0.35, 0.45);
    });

    // Intrusion Mode State
    let intrusionActive = false;
    window.HSS3D = window.HSS3D || {};
    window.HSS3D.setIntrusionMode = function (active) {
      intrusionActive = Boolean(active);
      rimAmber.color.setHex(intrusionActive ? 0xef4444 : 0xffa726);
      baseRingMeshes.forEach((m) => {
        m.material.color.setHex(intrusionActive ? 0xff5252 : 0xffb020);
      });
    };

    function onResize() {
      const w = container.clientWidth || 520;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    function animate() {
      const t = clock.getElapsedTime();

      if (!isDragging) {
        targetRotY += (-0.12 + Math.sin(t * 0.55) * 0.14 - targetRotY) * 0.025;
        targetRotX += (0.06 - targetRotX) * 0.025;
      }

      assemblyGroup.rotation.y += (targetRotY - assemblyGroup.rotation.y) * 0.09;
      assemblyGroup.rotation.x += (targetRotX - assemblyGroup.rotation.x) * 0.09;
      assemblyGroup.position.y = Math.sin(t * 1.3) * 0.05;

      // Spin Holographic Base Rings
      baseRingMeshes.forEach((m, idx) => {
        m.rotation.z = t * (0.35 + idx * 0.18) * (idx % 2 === 0 ? 1 : -1);
      });

      // LED & Buzzer State Logic
      if (intrusionActive) {
        const flash = Math.sin(t * 14) > 0 ? 1 : 0.15;
        redLed.bulbMat.emissiveIntensity = 1.9 * flash;
        redLed.light.intensity = 2.6 * flash;

        greenLed.bulbMat.emissiveIntensity = 0.08;
        greenLed.light.intensity = 0.05;

        // Expanding Piezo Alarm Shockwave
        const waveCycle = (t * 2.4) % 1;
        alarmWaveRing.scale.setScalar(1 + waveCycle * 3.4);
        alarmWaveMat.opacity = (1 - waveCycle) * 0.85;
      } else {
        greenLed.bulbMat.emissiveIntensity = 1.25 + Math.sin(t * 2.5) * 0.15;
        greenLed.light.intensity = 1.6;

        redLed.bulbMat.emissiveIntensity = 0.14;
        redLed.light.intensity = 0.1;

        alarmWaveMat.opacity = 0;
      }

      // TX LED Blink
      onboardTxLed.visible = intrusionActive ? Math.floor(t * 10) % 2 === 0 : Math.floor(t * 2) % 3 === 0;

      // Wire Signal Pulses
      wirePulses.forEach((wp) => {
        wp.t = (wp.t + (intrusionActive ? 0.018 : 0.007)) % 1;
        const pos = wp.curve.getPointAt(wp.t);
        wp.spark.position.copy(pos);
      });

      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    }

    animate();
  }

  function bootScenes() {
    initHero3D();
    initArduino3D();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootScenes);
  } else {
    bootScenes();
  }
})();
