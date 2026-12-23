// Renderer, camera, lights, resize, input and the render loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createTree, TREE_SIZE, mulberry32 } from './tree.js';
import { createGifts } from './gifts.js';
import { createSnow, createSparkles } from './snow.js';
import { tween, ease, wait } from './tween.js';

const POLAR = { wide: 1.24, compact: 1.04 }; // camera angle from vertical (19° / 30° above the horizon)
// Orbit centre and sway per layout. In portrait the orbit centre sits between
// the tree and the pile of presents, so the sway doesn't swing them off screen.
const TARGET = { wide: new THREE.Vector3(0, 1.5, 0), compact: new THREE.Vector3(0, 1.45, 0.9) };
const SWAY = { wide: THREE.MathUtils.degToRad(20), compact: THREE.MathUtils.degToRad(12) };
const TAP_MOVE = 8;
const TAP_TIME = 400;

function groundTexture(edgeColor) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(250,253,255,1)');
  g.addColorStop(0.8, 'rgba(240,247,252,0.75)');
  g.addColorStop(1, 'rgba(240,247,252,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hexToRgb(hex) {
  const c = new THREE.Color();
  c.setStyle(hex, THREE.NoColorSpace);
  return new THREE.Vector3(c.r, c.g, c.b);
}

// Full-screen radial gradient matching the CSS background. Colours are mixed
// and written in sRGB directly, so it isn't tone mapped.
function makeBackground(bg) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCenter: { value: hexToRgb(bg.center) }, uEdge: { value: hexToRgb(bg.edge) }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `
      uniform vec3 uCenter; uniform vec3 uEdge; varying vec2 vUv;
      void main() {
        vec2 p = vec2((vUv.x - 0.5) / 1.2, ((1.0 - vUv.y) - 0.42) / 0.9);
        float t = clamp((length(p) - 0.22) / 0.78, 0.0, 1.0);
        gl_FragColor = vec4(mix(uCenter, uEdge, t), 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function blobTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(30,50,60,0.38)');
  g.addColorStop(0.5, 'rgba(30,50,60,0.16)');
  g.addColorStop(1, 'rgba(30,50,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

export async function createExperience({ canvas, cfg, photos, reducedMotion, hooks }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(cfg.background.edge, 1);

  const scene = new THREE.Scene();
  scene.add(makeBackground(cfg.background));
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);

  // Lights: hemisphere, warm key with shadows, soft fill
  scene.add(new THREE.HemisphereLight('#eef6ff', '#d8cbb8', 1.35));
  const key = new THREE.DirectionalLight('#ffe3bd', 2.3);
  key.position.set(3.2, 7.5, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4.2, right: 4.2, top: 5, bottom: -3.2, near: 1, far: 20 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 5;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#cfe2ff', 0.75);
  fill.position.set(-5, 3, -1.5);
  scene.add(fill);

  // Ground: soft snowy disc fading into the background, with a contact shadow
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(5.4, 72),
    new THREE.MeshStandardMaterial({ map: groundTexture(cfg.background.edge), transparent: true, roughness: 1, depthWrite: false, emissive: '#e4eef6', emissiveIntensity: 0.32 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.renderOrder = -2;
  scene.add(ground);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, toneMapped: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.004;
  blob.renderOrder = -1;
  scene.add(blob);

  const tree = createTree(cfg);
  scene.add(tree.group);

  const isCompact = () => (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight) < 0.85;
  const gifts = createGifts({ cfg, photos, reducedMotion, compact: isCompact(), anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  scene.add(gifts.group);

  const isSmall = Math.min(window.innerWidth, window.innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
  const snow = createSnow({ count: !cfg.tree.snow ? 0 : reducedMotion ? 60 : isSmall ? 250 : 500 });
  scene.add(snow.points);
  const sparkles = createSparkles(200);
  scene.add(sparkles.points);

  // Controls
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.6;
  controls.minPolarAngle = 0.85;
  controls.maxPolarAngle = 1.45;
  controls.enabled = false;

  // ---------- Framing ----------
  const framePts = [];
  function buildFramePoints() {
    framePts.length = 0;
    const R = TREE_SIZE.radius;
    for (let a = 0; a < 12; a++) {
      const x = Math.cos((a / 12) * Math.PI * 2) * R, z = Math.sin((a / 12) * Math.PI * 2) * R;
      framePts.push(new THREE.Vector3(x, 0.3, z));
    }
    framePts.push(new THREE.Vector3(0, TREE_SIZE.starY + 0.36, 0), new THREE.Vector3(0.36, TREE_SIZE.starY, 0), new THREE.Vector3(-0.36, TREE_SIZE.starY, 0));
    framePts.push(...gifts.framingPoints());
  }
  buildFramePoints();
  const layoutKey = () => (gifts.compact ? 'compact' : 'wide');
  const polar = () => POLAR[layoutKey()];
  const target = () => TARGET[layoutKey()];
  controls.target.copy(target());

  const probe = new THREE.PerspectiveCamera();
  const tmp = new THREE.Vector3();
  let fitDistance = 12;

  function fits(dist, w, h, pads, az) {
    probe.position.setFromSphericalCoords(dist, polar(), az).add(target());
    probe.lookAt(target());
    probe.updateMatrixWorld();
    probe.updateProjectionMatrix();
    const xLim = 1 - (2 * 14) / w;
    const yTop = 1 - (2 * pads.top) / h;
    const yBot = -1 + (2 * pads.bottom) / h;
    for (const p of framePts) {
      tmp.copy(p).project(probe);
      if (tmp.x < -xLim || tmp.x > xLim || tmp.y > yTop || tmp.y < yBot) return false;
    }
    return true;
  }

  function computeFit(w, h) {
    const aspect = w / h;
    probe.aspect = camera.aspect = aspect;
    probe.fov = camera.fov = aspect < 0.8 ? 44 : 36;
    probe.near = camera.near; probe.far = camera.far;
    const labelPad = cfg.tree.label ? (aspect < 0.8 ? 92 : 84) : 26;
    const pads = { top: labelPad + safeInset('top'), bottom: 70 + safeInset('bottom') };
    const angles = reducedMotion || !cfg.tree.autoRotate ? [0] : [0, -SWAY[layoutKey()], SWAY[layoutKey()]];
    let lo = 3, hi = 40;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (angles.every((az) => fits(mid, w, h, pads, az))) hi = mid; else lo = mid;
    }
    return hi;
  }

  function safeInset(side) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(`--safe-${side}`);
    return parseFloat(v) || 0;
  }

  let size = { w: 0, h: 0 };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w === size.w && h === size.h) return;
    size = { w, h };
    renderer.setSize(w, h, false);
    const relaid = gifts.relayout(isCompact());
    if (relaid) {
      buildFramePoints();
      controls.target.copy(target());
    }
    fitDistance = computeFit(w, h);
    camera.updateProjectionMatrix();
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const placed = camera.position.lengthSq() > 0;
    const az = placed ? sph.theta : 0;
    const phi = placed && !relaid ? sph.phi : polar();
    camera.position.setFromSphericalCoords(fitDistance, phi, az).add(controls.target);
    camera.lookAt(controls.target);
    controls.minDistance = fitDistance * 0.62;
    controls.maxDistance = fitDistance * 1.25;
    controls.update();
    markShadows();
    if (!running) renderOnce();
  }

  // ---------- Auto-sway ----------
  const sway = { enabled: false, time: 0, center: 0, resumeAt: 0, idle: true };
  function pauseSway() {
    sway.idle = false;
    sway.resumeAt = Infinity;
  }
  function scheduleSwayResume() {
    sway.resumeAt = performance.now() + 4000;
  }
  controls.addEventListener('start', pauseSway);
  controls.addEventListener('end', scheduleSwayResume);

  function updateSway(dt) {
    if (!sway.enabled) return;
    if (!sway.idle) {
      if (performance.now() < sway.resumeAt) return;
      sway.idle = true;
      sway.center = controls.getAzimuthalAngle();
      sway.time = 0;
    }
    sway.time += dt;
    sway.center += (0 - sway.center) * Math.min(1, dt * 0.25);
    const az = sway.center + SWAY[layoutKey()] * Math.sin(sway.time * 0.22);
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    sph.theta = az;
    camera.position.setFromSpherical(sph).add(controls.target);
  }

  // ---------- Picking ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const targets = gifts.hitTargets.filter((o) => {
      if (o.userData.type === 'polaroid') return o.visible && o.userData.ready;
      let p = o;
      while (p.parent && p.parent !== gifts.group) p = p.parent;
      return p.visible;
    });
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    // Polaroids win, then the present actually under the finger, then the
    // larger invisible hit boxes
    const hit = hits.find((h) => h.object.userData.type === 'polaroid')
      || hits.find((h) => h.object.userData.solid)
      || hits[0];
    return hit.object.userData;
  }

  const down = new Map();
  function onPointerDown(e) {
    down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    pauseSway();
  }
  function onPointerUp(e) {
    const d = down.get(e.pointerId);
    down.delete(e.pointerId);
    scheduleSwayResume();
    if (!d || down.size) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved < TAP_MOVE && performance.now() - d.t < TAP_TIME) {
      const hit = pick(e.clientX, e.clientY);
      if (hit) hooks.onTap(hit.index, hit.type);
    }
  }
  function onPointerCancel(e) {
    down.delete(e.pointerId);
    scheduleSwayResume();
  }
  let hoverQueued = null;
  function onPointerMove(e) {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    hoverQueued = { x: e.clientX, y: e.clientY };
  }
  function onPointerLeave() {
    hoverQueued = null;
    setHover(-1);
  }
  let hovered = -1;
  function setHover(i) {
    if (i === hovered) return;
    hovered = i;
    gifts.setHover(i);
    canvas.classList.toggle('is-hovering', i >= 0);
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', () => { pauseSway(); scheduleSwayResume(); }, { passive: true });

  // ---------- Loop ----------
  let running = false;
  let paused = false;
  let lost = false;
  let rafId = 0;
  let last = 0;
  let elapsed = 0;
  let shadowFrames = 2;
  let entranceActive = false;

  function markShadows(frames = 2) { shadowFrames = Math.max(shadowFrames, frames); }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    elapsed += dt;
    try {
      tick(dt);
      renderOnce();
    } catch (err) {
      stop();
      console.warn('3D rendering stopped.', err);
      hooks.onFatal?.();
    }
  }

  function tick(dt) {
    if (hoverQueued && hooks.canInteract()) {
      const h = pick(hoverQueued.x, hoverQueued.y);
      setHover(h ? h.index : -1);
      hoverQueued = null;
    }
    updateSway(dt);
    if (controls.enabled) controls.update(dt);
    else camera.lookAt(controls.target);
    tree.fairy.update(elapsed);
    if (!reducedMotion) {
      tree.star.rotation.y = Math.sin(elapsed * 0.7) * 0.35 + (tree.star.userData.spin || 0);
      tree.starGlow.material.opacity = (tree.star.userData.glow ?? 1) * (0.72 + Math.sin(elapsed * 2.1) * 0.12);
    }
    gifts.update(dt, elapsed, camera);
    snow.update(dt);
    sparkles.update(dt);
    if (entranceActive || gifts.isAnimating) markShadows(1);
  }

  function renderOnce() {
    if (lost) return;
    if (shadowFrames > 0) {
      renderer.shadowMap.needsUpdate = true;
      shadowFrames--;
    }
    renderer.render(scene, camera);
  }

  function start() {
    if (rafId || paused || lost || document.hidden || !running) return;
    last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function onVisibility() {
    if (document.hidden) stop(); else start();
  }
  document.addEventListener('visibilitychange', onVisibility);

  let lostTimer = 0;
  function onContextLost(e) {
    e.preventDefault();
    lost = true;
    stop();
    lostTimer = setTimeout(() => hooks.onFatal?.(), 3000);
  }
  function onContextRestored() {
    clearTimeout(lostTimer);
    lost = false;
    markShadows();
    start();
  }
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  // ---------- Initial (pre-entrance) state ----------
  function setHiddenState() {
    tree.trunkPivot.scale.set(1, 0.0001, 1);
    tree.tiers.forEach((t) => t.scale.setScalar(0.0001));
    tree.ornaments.update(() => 0);
    tree.fairy.on = 0;
    tree.star.visible = false;
    tree.star.userData.glow = 0;
    gifts.hideAll();
  }
  function setFinalState() {
    tree.trunkPivot.scale.set(1, 1, 1);
    tree.tiers.forEach((t) => t.scale.setScalar(1));
    tree.ornaments.update(() => 1);
    tree.fairy.on = 1;
    tree.star.visible = true;
    tree.star.position.y = TREE_SIZE.starY;
    tree.star.userData.glow = 1;
    tree.star.userData.spin = 0;
    tree.starGlow.material.opacity = 0.8;
    gifts.showAll();
  }

  setHiddenState();
  resize();
  // Compile shaders while the intro is showing, so the entrance doesn't stutter
  setFinalState();
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
  setHiddenState();
  renderOnce();

  async function playEntrance() {
    running = true;
    entranceActive = true;
    canvas.classList.add('is-visible');
    start();

    if (reducedMotion) {
      setFinalState();
      snow.start();
      hooks.onReveal?.();
      await wait(0.5);
      finishEntrance();
      return;
    }

    const steps = [];
    // 1. Trunk, then tiers bottom to top, each overshooting a little
    steps.push(tween({ duration: 0.35, ease: ease.outCubic, onUpdate: (k) => tree.trunkPivot.scale.set(1, Math.max(k, 0.0001), 1) }));
    tree.tiers.forEach((t, i) => {
      steps.push(tween({
        duration: 0.6, delay: 0.18 + i * 0.12, ease: ease.outBack,
        onUpdate: (k) => t.scale.set(Math.max(k, 0.0001), Math.max(k, 0.0001), Math.max(k, 0.0001))
      }));
    });
    // 2. Ornaments pop, lowest first
    const jitter = tree.ornaments.placements.map(() => Math.random() * 0.18);
    steps.push(tween({
      duration: 1.0, delay: 0.95, ease: ease.linear,
      onUpdate: (p) => tree.ornaments.update((i, pl) => {
        const local = THREE.MathUtils.clamp((p - pl.tier * 0.09 - jitter[i]) / 0.28, 0, 1);
        return local === 0 ? 0 : ease.outBack(local, 2.4);
      })
    }));
    // 3. Fairy lights switch on, bottom to top
    steps.push(tween({ duration: 0.85, delay: 1.35, ease: ease.inOutCubic, onUpdate: (k) => { tree.fairy.on = k; } }));
    // 4. Star drops onto the top with a spin and a glow
    steps.push(tween({
      duration: 0.7, delay: 1.75, ease: ease.outBounce,
      onStart: () => { tree.star.visible = true; },
      onUpdate: (k, p) => {
        tree.star.position.y = TREE_SIZE.starY + (1 - k) * 1.6;
        tree.star.userData.spin = (1 - ease.outCubic(p)) * Math.PI * 3;
        tree.star.userData.glow = ease.outCubic(p);
      }
    }));
    steps.push(wait(2.15).then(() => sparkles.burst(new THREE.Vector3(0, TREE_SIZE.starY, 0.1), { count: 26, speed: 1.1, up: 0.9 })));
    // 5. Presents drop in one at a time
    for (let i = 0; i < gifts.count; i++) steps.push(gifts.drop(i, 2.05 + i * Math.min(0.13, 0.8 / gifts.count)));
    // 6. Label, hint and snow
    const revealAt = 2.05 + Math.min(gifts.count * 0.13, 0.8) + 0.2;
    steps.push(wait(revealAt).then(() => { snow.start(); hooks.onReveal?.(); }));

    await Promise.all(steps);
    finishEntrance();
  }

  function finishEntrance() {
    entranceActive = false;
    markShadows(2);
    controls.enabled = true;
    sway.enabled = cfg.tree.autoRotate && !reducedMotion;
    sway.idle = false;
    sway.resumeAt = performance.now() + 1200;
  }

  const api = {
    playEntrance,
    openGift: (i) => gifts.open(i, (pos) => sparkles.burst(pos, { count: 22, speed: 1.0, up: 1.6 })),
    isOpen: (i) => gifts.isOpen(i),
    getScreenRect: (i) => gifts.getScreenRect(i, camera, canvas.getBoundingClientRect()),
    focusGift: (i) => setHover(i),
    burst() {
      sparkles.burst(new THREE.Vector3(0, TREE_SIZE.starY, 0), { count: 70, speed: 2.2, up: 1.8 });
      sparkles.burst(new THREE.Vector3(0, 1.2, 1.6), { count: 60, speed: 2.4, up: 2.4, colors: ['#ffffff', '#ffe2a0', '#ff9a9a'] });
    },
    pause() {
      paused = true;
      stop();
    },
    resume() {
      paused = false;
      start();
    },
    dispose() {
      stop();
      running = false;
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      controls.dispose();
      renderer.dispose();
      canvas.classList.remove('is-visible');
    },
    debug: {
      renderer, camera, scene, gifts, controls,
      get fitDistance() { return fitDistance; },
      extents() {
        let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
        for (const p of framePts) {
          tmp.copy(p).project(camera);
          x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
        }
        return { x0, x1, y0, y1, n: framePts.length };
      },
      probeAt(dist, az) {
        probe.position.setFromSphericalCoords(dist, polar(), az).add(target());
        probe.lookAt(target());
        probe.updateMatrixWorld();
        probe.updateProjectionMatrix();
        let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
        for (const p of framePts) {
          tmp.copy(p).project(probe);
          x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
        }
        return { x0, x1, y0, y1, fov: probe.fov, aspect: probe.aspect };
      }
    }
  };
  return api;
}
