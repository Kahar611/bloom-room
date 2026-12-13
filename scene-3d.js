/**
 * ============================================================================
 * BLOOM ROOM — СКУЛЬПТУРНАЯ 3D-СЦЕНА (Three.js v0.170.0 + SVG-3D Fallback)
 * ============================================================================
 * - Многоярусная цветочная скульптура (Fibonacci + чашевидные лепестки)
 * - Материал MeshPhysicalMaterial (iridescence, transmission, clearcoat, sheen)
 * - Золотой стебель, тычинки, орбитальное кольцо и рой лепестков (InstancedMesh)
 * - Параллакс за курсором, свайп-вращение (touch-action: pan-y), скролл-раскрытие
 * - Адаптация под мобильные (dpr <= 1.5, вдвое меньше лепестков) и reduced-motion
 */

const PALETTE_PRESETS = {
  powdery: {
    petalColor: 0xff7da0,
    innerColor: 0xffc6d9,
    emissive: 0x3b0b1a,
    attenuation: 0xff3d68,
    sheen: 0xffd6e7,
    rimColor: 0xff4d79,
    cssPrimary: '#FF3D68',
    cssSecondary: '#FFB3C6',
    cssGlow: 'rgba(255, 61, 104, 0.34)',
  },
  terracotta: {
    petalColor: 0xff8c5a,
    innerColor: 0xffcf99,
    emissive: 0x3d1608,
    attenuation: 0xf56a2c,
    sheen: 0xffe0a3,
    rimColor: 0xff7b47,
    cssPrimary: '#FF6B3D',
    cssSecondary: '#FFC178',
    cssGlow: 'rgba(255, 107, 61, 0.34)',
  },
  white: {
    petalColor: 0xf4fffb,
    innerColor: 0xb9f5df,
    emissive: 0x0c2b22,
    attenuation: 0x10b981,
    sheen: 0x99f6e4,
    rimColor: 0x34d399,
    cssPrimary: '#0E9F6E',
    cssSecondary: '#A7F3D0',
    cssGlow: 'rgba(14, 159, 110, 0.30)',
  },
};

const SIZE_CONFIG = {
  S: { scale: 0.8, tiers: 2 },
  M: { scale: 1.0, tiers: 3 },
  L: { scale: 1.22, tiers: 4 },
};

const state3d = {
  ready: false,
  isFallback: false,
  size: 'M',
  palette: 'powdery',
  theme: 'bloom',
  reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
  targetScale: 1.0,
  currentScale: 1.0,
  pointerX: 0,
  pointerY: 0,
  swipeYaw: 0,
  swipeVelocity: 0,
  scrollProgress: 0,
  container: null,
  fallbackEl: null,
  api: null,
};

function syncFallbackVisuals() {
  if (!state3d.fallbackEl) return;
  const pal = PALETTE_PRESETS[state3d.palette] || PALETTE_PRESETS.powdery;
  const sz = SIZE_CONFIG[state3d.size] || SIZE_CONFIG.M;
  state3d.fallbackEl.style.setProperty('--fb-primary', pal.cssPrimary);
  state3d.fallbackEl.style.setProperty('--fb-secondary', pal.cssSecondary);
  state3d.fallbackEl.style.setProperty('--fb-glow', pal.cssGlow);
  state3d.fallbackEl.style.setProperty('--fb-scale', String(sz.scale));
  state3d.fallbackEl.dataset.size = state3d.size;
}

function activateFallback(reason) {
  state3d.isFallback = true;
  if (state3d.fallbackEl) {
    state3d.fallbackEl.hidden = false;
    syncFallbackVisuals();
  }
  if (reason) {
    console.info('Bloom Room 3D fallback active:', reason);
  }
}

export function setFlowerSize(size) {
  if (!SIZE_CONFIG[size]) return;
  state3d.size = size;
  state3d.targetScale = SIZE_CONFIG[size].scale;
  if (state3d.api) state3d.api.applySize(size);
  syncFallbackVisuals();
}

export function setFlowerPalette(palette) {
  if (!PALETTE_PRESETS[palette]) return;
  state3d.palette = palette;
  if (state3d.api) state3d.api.applyPalette(palette);
  syncFallbackVisuals();
}

export function setFlowerTheme(theme) {
  state3d.theme = theme === 'tropic' ? 'tropic' : 'bloom';
  if (state3d.api) state3d.api.applyTheme(state3d.theme);
}

export function setReducedMotion(reduced) {
  state3d.reducedMotion = Boolean(reduced);
  if (state3d.api) state3d.api.renderOnce();
}

export async function initFlowerScene({ container, fallbackEl }) {
  state3d.container = container;
  state3d.fallbackEl = fallbackEl;
  if (!container) return;

  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  mq?.addEventListener?.('change', (e) => setReducedMotion(e.matches));

  let dragging = false;
  let lastClientX = 0;

  container.addEventListener('pointermove', (e) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state3d.pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    state3d.pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    if (dragging) {
      const dx = e.clientX - lastClientX;
      lastClientX = e.clientX;
      state3d.swipeVelocity = dx * 0.013;
      state3d.swipeYaw += state3d.swipeVelocity;
    }
    if (state3d.isFallback && !state3d.reducedMotion && state3d.fallbackEl) {
      state3d.fallbackEl.style.setProperty(
        '--fb-tilt',
        `rotateY(${(state3d.pointerX * 15).toFixed(2)}deg) rotateX(${(-state3d.pointerY * 11).toFixed(2)}deg)`
      );
    }
  });

  container.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastClientX = e.clientX;
  });

  window.addEventListener('pointerup', () => {
    dragging = false;
  });

  window.addEventListener(
    'scroll',
    () => {
      const maxScroll = Math.max(window.innerHeight * 1.35, 680);
      state3d.scrollProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      if (state3d.reducedMotion && state3d.api) state3d.api.renderOnce();
    },
    { passive: true }
  );

  try {
    const THREE = await import('https://unpkg.com/three@0.170.0/build/three.module.js');

    const width = container.clientWidth || 440;
    const height = container.clientHeight || 420;
    const isMobile = window.innerWidth < 768;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(
      isMobile ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    renderer.domElement.className = 'scene-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    if (fallbackEl) fallbackEl.hidden = true;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 50);
    camera.position.set(0, 1.1, 5.25);

    // Студийное освещение (тёплый дневной свет + мята + коралловый контровой свет)
    const hemiLight = new THREE.HemisphereLight(0xfff9f2, 0xd9f5ea, 1.35);
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
    keyLight.position.set(3.8, 5.8, 4.2);

    const coralRim = new THREE.PointLight(0xff4d79, 6.2, 15);
    coralRim.position.set(-3.2, 2.4, 2.4);

    const mintFill = new THREE.PointLight(0x34d399, 5.0, 14);
    mintFill.position.set(3.2, 1.4, -2.2);

    const amberUnder = new THREE.PointLight(0xf59e0b, 3.8, 11);
    amberUnder.position.set(0, -1.7, 2.4);

    scene.add(hemiLight, keyLight, coralRim, mintFill, amberUnder);

    const initialPal = PALETTE_PRESETS[state3d.palette];

    const outerPetalMat = new THREE.MeshPhysicalMaterial({
      color: initialPal.petalColor,
      emissive: initialPal.emissive,
      emissiveIntensity: 0.2,
      roughness: 0.17,
      metalness: 0.03,
      transmission: 0.44,
      thickness: 0.42,
      ior: 1.45,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      iridescence: 1.0,
      iridescenceIOR: 1.4,
      iridescenceThicknessRange: [150, 540],
      attenuationColor: new THREE.Color(initialPal.attenuation),
      attenuationDistance: 1.5,
      sheen: 1.0,
      sheenColor: new THREE.Color(initialPal.sheen),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
    });

    const innerPetalMat = new THREE.MeshPhysicalMaterial({
      color: initialPal.innerColor,
      emissive: initialPal.emissive,
      emissiveIntensity: 0.16,
      roughness: 0.15,
      metalness: 0.02,
      transmission: 0.32,
      clearcoat: 0.9,
      iridescence: 0.92,
      iridescenceIOR: 1.36,
      sheen: 0.9,
      sheenColor: new THREE.Color(initialPal.sheen),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
    });

    const goldMaterial = new THREE.MeshStandardMaterial({
      color: 0xf4b942,
      metalness: 0.88,
      roughness: 0.2,
      emissive: 0x3b2404,
      emissiveIntensity: 0.18,
    });

    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.72,
      ior: 1.5,
      iridescence: 0.8,
      clearcoat: 1.0,
    });

    function createSculptedPetalGeometry() {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.bezierCurveTo(0.45, 0.3, 0.56, 1.0, 0, 1.42);
      shape.bezierCurveTo(-0.56, 1.0, -0.45, 0.3, 0, 0);

      const geom = new THREE.ShapeGeometry(shape, 16);
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const wave = Math.sin((y / 1.42) * Math.PI) * 0.24 - x * x * 0.44;
        const tipCurl = Math.pow(Math.max(0, y / 1.42), 2.4) * -0.14;
        pos.setZ(i, wave + tipCurl);
      }
      geom.computeVertexNormals();
      return geom;
    }

    const sculptureGroup = new THREE.Group();
    sculptureGroup.position.y = -0.14;
    scene.add(sculptureGroup);

    // Изогнутый золотой стебель + чашелистик
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.08, -0.75, 0.05),
      new THREE.Vector3(-0.06, -1.55, -0.04),
      new THREE.Vector3(0.02, -2.35, 0),
    ]);
    const stemMesh = new THREE.Mesh(
      new THREE.TubeGeometry(stemCurve, 22, 0.036, 10, false),
      goldMaterial
    );
    sculptureGroup.add(stemMesh);

    const calyxMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.32, 16, 1, true),
      goldMaterial
    );
    calyxMesh.position.y = -0.05;
    calyxMesh.rotation.x = Math.PI;
    sculptureGroup.add(calyxMesh);

    // Сердцевина + золотые тычинки
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 16), goldMaterial);
    coreMesh.position.y = 0.22;
    sculptureGroup.add(coreMesh);

    const stamenGroup = new THREE.Group();
    const stCyl = new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6);
    const stTip = new THREE.SphereGeometry(0.032, 10, 10);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const h = new THREE.Group();
      h.rotation.y = a;
      h.rotation.z = 0.2 + (i % 3) * 0.14;
      const cyl = new THREE.Mesh(stCyl, goldMaterial);
      cyl.position.y = 0.34;
      const tip = new THREE.Mesh(stTip, goldMaterial);
      tip.position.y = 0.56;
      h.add(cyl, tip);
      stamenGroup.add(h);
    }
    sculptureGroup.add(stamenGroup);

    // 4 яруса лепестков
    const petalGeom = createSculptedPetalGeometry();
    const tierConfigs = [
      { count: 5, radius: 0.14, y: 0.16, baseTilt: 0.32, scale: 0.72, twist: 0.15, inner: true },
      { count: 7, radius: 0.22, y: 0.11, baseTilt: 0.62, scale: 0.92, twist: 0.48, inner: true },
      { count: 9, radius: 0.31, y: 0.05, baseTilt: 0.92, scale: 1.08, twist: 0.22, inner: false },
      { count: 11, radius: 0.39, y: -0.01, baseTilt: 1.18, scale: 1.24, twist: 0.64, inner: false },
    ];

    const tierGroups = [];
    const petalPivots = [];

    tierConfigs.forEach((cfg, tierIdx) => {
      const tg = new THREE.Group();
      for (let i = 0; i < cfg.count; i++) {
        const angle = (i / cfg.count) * Math.PI * 2 + cfg.twist;
        const pivot = new THREE.Group();
        pivot.rotation.y = angle;
        pivot.position.set(Math.sin(angle) * cfg.radius, cfg.y, Math.cos(angle) * cfg.radius);

        const mesh = new THREE.Mesh(petalGeom, cfg.inner ? innerPetalMat : outerPetalMat);
        mesh.scale.setScalar(cfg.scale);
        mesh.rotation.x = cfg.baseTilt;
        pivot.add(mesh);
        tg.add(pivot);
        petalPivots.push({ mesh, baseTilt: cfg.baseTilt, tierIdx });
      }
      tierGroups.push(tg);
      sculptureGroup.add(tg);
    });

    // Кинетическое золотое орбитальное кольцо и жемчужные капли росы
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.012, 10, 64),
      goldMaterial
    );
    orbitRing.rotation.x = 1.18;
    orbitRing.rotation.y = 0.24;
    sculptureGroup.add(orbitRing);

    const dewGroup = new THREE.Group();
    const dewGeom = new THREE.SphereGeometry(0.055, 14, 14);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const drop = new THREE.Mesh(dewGeom, pearlMat);
      drop.position.set(Math.cos(a) * 1.42, 0, Math.sin(a) * 1.42);
      dewGroup.add(drop);
    }
    orbitRing.add(dewGroup);

    // Рой парящих лепестков (InstancedMesh)
    const swarmCount = isMobile ? 24 : 52;
    const instGeom = petalGeom.clone();
    instGeom.scale(0.24, 0.24, 0.24);
    const instMat = new THREE.MeshPhysicalMaterial({
      color: initialPal.petalColor,
      roughness: 0.22,
      metalness: 0.04,
      iridescence: 0.9,
      iridescenceIOR: 1.35,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    const petalSwarm = new THREE.InstancedMesh(instGeom, instMat, swarmCount);
    const swarmData = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < swarmCount; i++) {
      swarmData.push({
        angle: Math.random() * Math.PI * 2,
        radius: 1.5 + Math.random() * 1.85,
        yBase: -1.05 + Math.random() * 2.4,
        speed: 0.18 + Math.random() * 0.26,
        phase: Math.random() * Math.PI * 2,
        spinX: (Math.random() - 0.5) * 1.25,
        spinY: (Math.random() - 0.5) * 1.45,
      });
    }
    scene.add(petalSwarm);

    const api = {
      applySize(size) {
        const cfg = SIZE_CONFIG[size] || SIZE_CONFIG.M;
        state3d.targetScale = cfg.scale;
        tierGroups.forEach((tg, idx) => {
          tg.visible = idx < cfg.tiers;
        });
        if (state3d.reducedMotion) api.renderOnce();
      },
      applyPalette(palKey) {
        const pal = PALETTE_PRESETS[palKey] || PALETTE_PRESETS.powdery;
        outerPetalMat.color.setHex(pal.petalColor);
        outerPetalMat.emissive.setHex(pal.emissive);
        outerPetalMat.attenuationColor.setHex(pal.attenuation);
        outerPetalMat.sheenColor.setHex(pal.sheen);
        innerPetalMat.color.setHex(pal.innerColor);
        innerPetalMat.emissive.setHex(pal.emissive);
        innerPetalMat.sheenColor.setHex(pal.sheen);
        instMat.color.setHex(pal.petalColor);
        coralRim.color.setHex(pal.rimColor);
        if (state3d.reducedMotion) api.renderOnce();
      },
      applyTheme(theme) {
        if (theme === 'tropic') {
          hemiLight.intensity = 1.15;
          keyLight.intensity = 2.4;
          coralRim.intensity = 7.2;
        } else {
          hemiLight.intensity = 1.45;
          keyLight.intensity = 2.35;
          coralRim.intensity = 5.8;
        }
        if (state3d.reducedMotion) api.renderOnce();
      },
      renderOnce() {
        renderer.render(scene, camera);
      },
    };

    state3d.api = api;
    state3d.ready = true;
    api.applySize(state3d.size);
    api.applyPalette(state3d.palette);
    api.applyTheme(state3d.theme);

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (state3d.reducedMotion) api.renderOnce();
      });
    });
    ro.observe(container);

    const startTime = performance.now();
    function tick(now) {
      requestAnimationFrame(tick);
      if (state3d.reducedMotion) return;

      const t = (now - startTime) * 0.001;

      state3d.currentScale += (state3d.targetScale - state3d.currentScale) * 0.08;
      sculptureGroup.scale.setScalar(state3d.currentScale);

      state3d.swipeVelocity *= 0.94;
      state3d.swipeYaw += state3d.swipeVelocity;

      const targetRotY = t * 0.24 + state3d.pointerX * 0.36 + state3d.swipeYaw;
      const targetRotX = 0.14 - state3d.pointerY * 0.2 + state3d.scrollProgress * 0.28;
      sculptureGroup.rotation.y += (targetRotY - sculptureGroup.rotation.y) * 0.07;
      sculptureGroup.rotation.x += (targetRotX - sculptureGroup.rotation.x) * 0.07;

      orbitRing.rotation.z = t * 0.28;

      const breath = Math.sin(t * 1.4) * 0.03;
      const bloomOpen = state3d.scrollProgress * 0.34 + breath;
      for (const p of petalPivots) {
        p.mesh.rotation.x = p.baseTilt + bloomOpen * (0.55 + p.tierIdx * 0.15);
      }

      const targetCamY = 1.1 + state3d.scrollProgress * 0.95;
      const targetCamZ = 5.25 - state3d.scrollProgress * 0.55;
      camera.position.y += (targetCamY - camera.position.y) * 0.06;
      camera.position.z += (targetCamZ - camera.position.z) * 0.06;
      camera.lookAt(0, 0.1, 0);

      for (let i = 0; i < swarmCount; i++) {
        const s = swarmData[i];
        const a = s.angle + t * s.speed;
        const y = s.yBase + Math.sin(t * 0.95 + s.phase) * 0.28;
        dummy.position.set(Math.cos(a) * s.radius, y, Math.sin(a) * s.radius);
        dummy.rotation.set(t * s.spinX + s.phase, t * s.spinY, a * 0.5);
        dummy.updateMatrix();
        petalSwarm.setMatrixAt(i, dummy.matrix);
      }
      petalSwarm.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
    }

    if (state3d.reducedMotion) api.renderOnce();
    else requestAnimationFrame(tick);
  } catch (err) {
    activateFallback(err?.message || 'WebGL unavailable');
  }
}
