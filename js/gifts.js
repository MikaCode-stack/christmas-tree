// Presents under the tree: layout, geometry, opening animation and the
// polaroids that float above opened boxes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32, TREE_SIZE } from './tree.js';
import { tween, ease } from './tween.js';

const POLAROID_W = 0.5;
const POLAROID_H = POLAROID_W * (600 / 512);
const LID_H = 0.11;
const GAP = 0.12;

// ---------- Layout ----------

// Wide layout (landscape): slots on a half-step grid, a front arc and a
// staggered back row.
const WIDE_SLOTS = {
  1: { f: [0], b: [] },
  2: { f: [-0.5, 0.5], b: [] },
  3: { f: [-1, 0, 1], b: [] },
  4: { f: [-1.5, -0.5, 0.5, 1.5], b: [] },
  5: { f: [-1, 0, 1], b: [-0.5, 0.5] },
  6: { f: [-1.5, -0.5, 0.5, 1.5], b: [-1, 1] },
  7: { f: [-1.5, -0.5, 0.5, 1.5], b: [-1, 0, 1] },
  8: { f: [-1.5, -0.5, 0.5, 1.5], b: [-2, -1, 1, 2] }
};

// Compact layout (portrait phones): a staggered pile, no wider than the tree.
const COMPACT_SLOTS = {
  1: { f: [0], m: [], b: [] },
  2: { f: [-0.5, 0.5], m: [], b: [] },
  3: { f: [-1, 0, 1], m: [], b: [] },
  4: { f: [-0.5, 0.5], m: [-1, 1], b: [] },
  5: { f: [-1, 0, 1], m: [-0.5, 0.5], b: [] },
  6: { f: [-1, 0, 1], m: [-0.5, 0.5], b: [0] },
  7: { f: [-1, 0, 1], m: [-0.5, 0.5], b: [-1, 1] },
  8: { f: [-1, 0, 1], m: [-0.5, 0.5], b: [-1, 0, 1] }
};

export function layoutGifts(dims, compact = false) {
  const n = dims.length;
  if (!n) return [];
  const fr = dims.map((d) => 0.5 * Math.hypot(d.w, d.d));
  const maxFr = Math.max(...fr);
  const spacing = 2 * maxFr + GAP;
  const rBack = TREE_SIZE.radius + maxFr + 0.12;
  const rSide = rBack + 0.4;
  const m = Math.min(n, 8);

  let step = 1;
  let depth = Math.sqrt(Math.max(0, spacing * spacing - (spacing / 2) ** 2)) + 0.04;
  for (let attempt = 0; attempt < 80; attempt++) {
    const out = [];
    if (compact) {
      // Rows by x position, so the pile stays narrow; z from the row radius
      const slots = COMPACT_SLOTS[m];
      const rows = [['b', 'back', rBack], ['m', 'mid', rBack + depth], ['f', 'front', rBack + depth * 2]];
      const used = rows.filter(([k]) => slots[k].length);
      // Rows that are used are packed from the tree outward
      used.forEach(([k, row], idx) => {
        const r = rBack + depth * idx;
        slots[k].forEach((sx) => {
          const x = sx * spacing * step;
          const z = Math.sqrt(Math.max(0, r * r - x * x));
          out.push({ x, z, angle: Math.atan2(x, z), row: used.length === 1 ? 'front' : row, r: Math.hypot(x, z) });
        });
      });
    } else {
      const slots = WIDE_SLOTS[m];
      const rFront = slots.b.length ? rBack + 0.74 : rBack + 0.34;
      const a = (spacing / rFront) * step;
      slots.f.forEach((sx) => out.push({ angle: sx * a, r: rFront, row: 'front' }));
      slots.b.forEach((sx) => out.push({ angle: sx * a, r: rBack, row: 'back' }));
    }
    // 9 to 12: continue around the sides, alternating left and right
    const extra = n - out.length;
    const maxAngle = Math.max(...out.map((o) => Math.abs(o.angle ?? Math.atan2(o.x, o.z))));
    const sideStep = (spacing / rSide) * step;
    for (let k = 0; k < extra; k++) {
      const side = k % 2 ? 1 : -1;
      const ring = Math.floor(k / 2);
      out.push({ angle: side * (maxAngle + sideStep * (ring + 1)), r: rSide, row: 'side' });
    }
    const placed = out.slice(0, n).map((o, i) => ({
      ...o,
      x: o.x ?? Math.sin(o.angle) * o.r,
      z: o.z ?? Math.cos(o.angle) * o.r,
      fr: fr[i]
    }));
    if (!hasOverlap(placed)) return placed;
    step *= 1.04;
    depth *= 1.02;
  }
  console.warn('Present layout: could not avoid every overlap.');
  return [];
}

function hasOverlap(placed) {
  for (let i = 0; i < placed.length; i++) {
    if (Math.hypot(placed[i].x, placed[i].z) - placed[i].fr < TREE_SIZE.radius + 0.04) return true;
    for (let j = i + 1; j < placed.length; j++) {
      const d = Math.hypot(placed[i].x - placed[j].x, placed[i].z - placed[j].z);
      if (d < placed[i].fr + placed[j].fr + GAP * 0.5) return true;
    }
  }
  return false;
}

// ---------- Geometry helpers ----------

function mergeParts(parts) {
  const pos = [];
  const nor = [];
  for (const { geo, matrix } of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(matrix);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function paperTexture(color, pattern, accent) {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = accent;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.22;
  if (pattern === 0) {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      ctx.beginPath();
      ctx.arc(x * 32 + (y % 2) * 16 + 8, y * 32 + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 1) {
    ctx.lineWidth = 7;
    for (let k = -s; k < s * 2; k += 26) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + s, s); ctx.stroke();
    }
  } else if (pattern === 2) {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = x * 32 + (y % 2) * 16 + 8, cy = y * 32 + 16;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 5, cy);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function insetTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s * 0.62);
  g.addColorStop(0, '#202020');
  g.addColorStop(0.7, '#5a5a5a');
  g.addColorStop(1, '#9a9a9a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Polaroid textures ----------

const CARD_W = 512;
const CARD_H = 600;
const PAD = 30;

function drawCardBase(ctx) {
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, CARD_W - 4, CARD_H - 4);
}

export function drawPolaroid(canvas, photo, focus, state) {
  const ctx = canvas.getContext('2d');
  drawCardBase(ctx);
  const size = CARD_W - PAD * 2;
  if (state === 'ok' && photo) {
    const w = photo.naturalWidth, h = photo.naturalHeight;
    const side = Math.min(w, h);
    let sx = (w - side) / 2, sy = (h - side) / 2;
    if (focus === 'top') sy = 0;
    if (focus === 'bottom') sy = h - side;
    if (focus === 'left') sx = 0;
    if (focus === 'right') sx = w - side;
    ctx.drawImage(photo, sx, sy, side, side, PAD, PAD, size, size);
    ctx.fillStyle = 'rgba(0,0,0,0.05)';
    ctx.fillRect(PAD, PAD, size, 3);
    return;
  }
  ctx.fillStyle = state === 'loading' ? '#eef2ef' : '#fbf1ea';
  ctx.fillRect(PAD, PAD, size, size);
  if (state === 'loading') return;
  ctx.setLineDash([16, 12]);
  ctx.strokeStyle = 'rgba(168,35,43,0.5)';
  ctx.lineWidth = 5;
  ctx.strokeRect(PAD + 8, PAD + 8, size - 16, size - 16);
  ctx.setLineDash([]);
  ctx.fillStyle = '#2f5440';
  ctx.textAlign = 'center';
  ctx.font = '800 38px Nunito, system-ui, sans-serif';
  ctx.fillText('Photo not found', CARD_W / 2, PAD + size / 2 - 24);
  ctx.font = '600 26px Nunito, system-ui, sans-serif';
  const name = state.file || '';
  wrapText(ctx, name, CARD_W / 2, PAD + size / 2 + 22, size - 50, 32);
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const parts = text.split(/(?<=\/)/);
  let line = '';
  for (const p of parts) {
    if (ctx.measureText(line + p).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = p;
      y += lh;
    } else line += p;
  }
  if (line) ctx.fillText(line, x, y);
}

// ---------- Presents ----------

export function createGifts({ cfg, photos, reducedMotion, compact = false, anisotropy = 4 }) {
  const rand = mulberry32(1225);
  const group = new THREE.Group();
  group.name = 'gifts';
  const n = cfg.gifts.length;

  const dims = cfg.gifts.map(() => ({
    w: 0.5 + rand() * 0.14,
    d: 0.44 + rand() * 0.12,
    h: 0.34 + rand() * 0.2
  }));
  let layout = layoutGifts(dims, compact);

  const insetTex = insetTexture();
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const polaroidGeo = new THREE.PlaneGeometry(POLAROID_W, POLAROID_H);
  const items = [];
  const hitTargets = [];

  cfg.gifts.forEach((gift, i) => {
    const { w, d, h } = dims[i];
    const paper = new THREE.Color(gift.paper);
    const ribbon = new THREE.Color(gift.ribbon);

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const paperMat = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: paperTexture(gift.paper, i % 4, '#' + ribbon.getHexString()), roughness: 0.62
    });
    paperMat.map.anisotropy = anisotropy;
    const ribbonMat = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.38, metalness: 0.05 });

    const box = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.045), paperMat);
    box.position.y = h / 2;
    box.castShadow = box.receiveShadow = true;

    const rw = 0.075;
    const bands = mergeParts([
      { geo: new THREE.BoxGeometry(w + 0.012, h - 0.01, rw), matrix: M(0, h / 2 - 0.004, 0) },
      { geo: new THREE.BoxGeometry(rw, h - 0.01, d + 0.012), matrix: M(0, h / 2 - 0.004, 0) }
    ]);
    const bandMesh = new THREE.Mesh(bands, ribbonMat);
    bandMesh.castShadow = true;

    const inset = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.07, d - 0.07),
      new THREE.MeshBasicMaterial({ color: paper.clone().multiplyScalar(0.7), map: insetTex })
    );
    inset.rotation.x = -Math.PI / 2;
    inset.position.y = h + 0.002;
    inset.visible = false;

    // Lid hinged at the back edge
    const lw = w + 0.04, ld = d + 0.04;
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, h - 0.035, -ld / 2);
    const lid = new THREE.Group();
    lid.position.z = ld / 2;
    const lidMesh = new THREE.Mesh(new RoundedBoxGeometry(lw, LID_H, ld, 3, 0.04), paperMat);
    lidMesh.position.y = LID_H / 2;
    lidMesh.castShadow = lidMesh.receiveShadow = true;
    const top = LID_H;
    const loop = new THREE.TorusGeometry(0.075, 0.024, 8, 18);
    const knot = new THREE.SphereGeometry(0.04, 12, 8);
    const tail = new THREE.BoxGeometry(0.045, 0.012, 0.16);
    const deco = mergeParts([
      { geo: new THREE.BoxGeometry(lw + 0.01, LID_H + 0.008, rw), matrix: M(0, LID_H / 2, 0) },
      { geo: new THREE.BoxGeometry(rw, LID_H + 0.008, ld + 0.01), matrix: M(0, LID_H / 2, 0) },
      { geo: loop, matrix: M(-0.07, top + 0.055, 0, 0, 0.35, 0.55, 1, 1, 0.8) },
      { geo: loop, matrix: M(0.07, top + 0.055, 0, 0, -0.35, -0.55, 1, 1, 0.8) },
      { geo: knot, matrix: M(0, top + 0.03, 0) },
      { geo: tail, matrix: M(-0.04, top + 0.012, 0.09, 0, 0.5, 0) },
      { geo: tail, matrix: M(0.04, top + 0.012, 0.09, 0, -0.5, 0) }
    ]);
    const decoMesh = new THREE.Mesh(deco, ribbonMat);
    decoMesh.castShadow = true;
    lid.add(lidMesh, decoMesh);
    lidPivot.add(lid);

    body.add(box, bandMesh, inset, lidPivot);
    [box, bandMesh, lidMesh, decoMesh].forEach((m) => { m.userData = { type: 'gift', index: i, solid: true }; });

    // Generous invisible hit box
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w * 1.3, (h + LID_H + 0.12) * 1.25, d * 1.3), hitMat);
    hit.position.y = (h + LID_H) / 2 + 0.04;
    hit.userData = { type: 'gift', index: i };
    root.add(hit);
    hitTargets.push(hit, box, bandMesh, lidMesh, decoMesh);

    // Polaroid (created now, shown when opened)
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    drawPolaroid(canvas, null, gift.focus, 'loading');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    const polaroid = new THREE.Mesh(polaroidGeo, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    polaroid.visible = false;
    polaroid.userData = { type: 'polaroid', index: i };
    group.add(polaroid);
    hitTargets.push(polaroid);

    group.add(root);
    items.push({
      i, root, body, lidPivot, inset, polaroid, tex, canvas, gift, dims: dims[i], slot: null,
      target: new THREE.Vector3(), yaw: (rand() - 0.5) * 0.4, opened: false, animating: false, hover: 0, hoverTarget: 0,
      bobPhase: rand() * Math.PI * 2, roll: (rand() - 0.5) * 0.12, polaroidK: 0,
      dropY: 0
    });

    // Draw the photo once it has loaded
    Promise.resolve(photos[i]).then((res) => {
      drawPolaroid(canvas, res && res.img, gift.focus, res && res.ok ? 'ok' : { file: gift.photo.replace(/^\.\//, '') });
      tex.needsUpdate = true;
    });
  });

  // Staggered polaroid heights per row, so every polaroid can be seen and tapped
  const ROW_LIFT = { front: 0.4, mid: 0.98, back: 1.5, side: 0.8 };
  function place(it, slot) {
    it.slot = slot;
    const wide = !compact;
    const lift = wide && slot.row === 'back' ? 1.0 : ROW_LIFT[slot.row];
    it.root.position.x = slot.x;
    it.root.position.z = slot.z;
    it.root.rotation.y = slot.angle + it.yaw;
    const out = new THREE.Vector3(slot.x, 0, slot.z).normalize();
    it.target.set(
      slot.x + out.x * 0.05,
      it.dims.h + LID_H + lift + POLAROID_H / 2 + (it.i % 2 ? 0.06 : 0),
      slot.z + out.z * 0.12
    );
  }
  items.forEach((it) => place(it, layout[it.i] || { x: (it.i - n / 2) * 0.8, z: 2.6, angle: 0, row: 'front' }));

  let animatingCount = 0;
  const track = (p) => { animatingCount++; return p.finally(() => animatingCount--); };

  const api = {
    group,
    hitTargets,
    items,
    get count() { return n; },
    get compact() { return compact; },

    relayout(nextCompact) {
      if (nextCompact === compact) return false;
      compact = nextCompact;
      layout = layoutGifts(dims, compact);
      items.forEach((it) => place(it, layout[it.i] || it.slot));
      return true;
    },
    get isAnimating() { return animatingCount > 0 || items.some((it) => Math.abs(it.hover - it.hoverTarget) > 0.001); },

    hideAll() {
      items.forEach((it) => { it.root.visible = false; });
    },
    showAll() {
      items.forEach((it) => { it.root.visible = true; it.root.position.y = 0; });
    },

    drop(i, delay = 0) {
      const it = items[i];
      return track(tween({
        duration: 0.62, delay, ease: ease.outBounce,
        onStart: () => { it.root.visible = true; },
        onUpdate: (k) => { it.root.position.y = (1 - k) * 2.2; }
      }));
    },

    isOpen: (i) => items[i]?.opened,

    async open(i, sparkle) {
      const it = items[i];
      if (!it || it.opened) return;
      it.opened = true;
      it.animating = true;
      const box = it.body;
      const fast = reducedMotion;
      const work = (async () => {
        if (!fast) {
          await tween({
            duration: 0.5, ease: ease.linear,
            onUpdate: (k) => {
              const damp = 1 - k;
              box.rotation.z = Math.sin(k * Math.PI * 5) * 0.09 * damp;
              box.rotation.x = Math.sin(k * Math.PI * 4 + 1) * 0.04 * damp;
              box.scale.set(1 + Math.sin(k * Math.PI * 5) * 0.03 * damp, 1 - Math.sin(k * Math.PI * 5) * 0.04 * damp, 1);
            }
          });
        }
        it.inset.visible = true;
        const lidLift = tween({
          duration: fast ? 0.2 : 0.75, ease: fast ? ease.outCubic : ease.outBack,
          onUpdate: (k) => {
            it.lidPivot.rotation.x = -2.25 * k;
            it.lidPivot.position.y = it.dims.h - 0.035 + Math.sin(Math.min(1, k) * Math.PI) * 0.16;
            it.lidPivot.rotation.z = Math.sin(k * Math.PI) * 0.15;
          }
        });
        const pos = new THREE.Vector3();
        it.root.getWorldPosition(pos);
        pos.y = it.dims.h + 0.1;
        if (!fast) sparkle?.(pos);
        it.polaroidFrom = new THREE.Vector3(it.root.position.x, it.dims.h * 0.6, it.root.position.z);
        it.polaroidK = 0;
        it.polaroid.visible = true;
        const poll = tween({
          duration: fast ? 0.25 : 0.9, delay: fast ? 0 : 0.12, ease: fast ? ease.outCubic : ease.outBackSoft,
          onUpdate: (k, p) => {
            it.polaroidK = k;
            if (p > 0.7) it.polaroid.userData.ready = true;
          }
        });
        await poll;
        it.polaroid.userData.ready = true;
        await lidLift;
      })();
      await track(work);
      it.animating = false;
    },

    setHover(i) {
      items.forEach((it) => { it.hoverTarget = it.i === i ? 1 : 0; });
    },

    update(dt, t, camera) {
      const camQ = camera.quaternion;
      for (const it of items) {
        it.hover += (it.hoverTarget - it.hover) * Math.min(1, dt * 12);
        it.body.position.y = it.hover * 0.07;
        if (it.polaroid.visible) {
          const k = it.polaroidK;
          const from = it.polaroidFrom || it.target;
          const bob = reducedMotion ? 0 : Math.sin(t * 1.5 + it.bobPhase) * 0.035 * Math.min(1, k);
          it.polaroid.position.lerpVectors(from, it.target, k);
          it.polaroid.position.y += bob + it.hover * 0.05;
          it.polaroid.scale.setScalar((0.25 + 0.75 * Math.min(k, 1.2)) * (compact ? 1.15 : 1));
          it.polaroid.quaternion.copy(camQ);
          it.polaroid.rotateZ(it.roll + (reducedMotion ? 0 : Math.sin(t * 1.1 + it.bobPhase) * 0.03));
        }
      }
    },

    // Screen rect (CSS px, viewport coordinates) of the polaroid, or of the box if closed.
    getScreenRect(i, camera, canvasRect) {
      const it = items[i];
      if (!it) return null;
      const pts = [];
      if (it.polaroid.visible) {
        it.polaroid.updateMatrixWorld();
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          pts.push(new THREE.Vector3(x * POLAROID_W / 2, y * POLAROID_H / 2, 0).applyMatrix4(it.polaroid.matrixWorld));
        }
      } else {
        const p = new THREE.Vector3();
        it.root.getWorldPosition(p);
        const s = it.dims.w / 2;
        pts.push(p.clone().add(new THREE.Vector3(-s, 0, 0)), p.clone().add(new THREE.Vector3(s, it.dims.h + LID_H, 0)));
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        p.project(camera);
        const x = canvasRect.left + (p.x * 0.5 + 0.5) * canvasRect.width;
        const y = canvasRect.top + (-p.y * 0.5 + 0.5) * canvasRect.height;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      return { left: minX, top: minY, width: maxX - minX, height: maxY - minY };
    },

    // Points the camera framing must keep in view
    framingPoints() {
      const pts = [];
      for (const it of items) {
        const { x, z } = it.slot;
        const r = 0.5 * Math.hypot(it.dims.w, it.dims.d);
        for (let a = 0; a < 8; a++) {
          const ax = Math.cos((a / 8) * Math.PI * 2) * r, az = Math.sin((a / 8) * Math.PI * 2) * r;
          pts.push(new THREE.Vector3(x + ax, 0, z + az), new THREE.Vector3(x + ax, it.dims.h + LID_H + 0.12, z + az));
        }
        const t = it.target;
        pts.push(
          new THREE.Vector3(t.x - POLAROID_W * 0.6, t.y + POLAROID_H * 0.6, t.z),
          new THREE.Vector3(t.x + POLAROID_W * 0.6, t.y + POLAROID_H * 0.6, t.z)
        );
      }
      return pts;
    },

    // Footprints for overlap checks in tests
    footprints() {
      return items.map((it) => ({ x: it.slot.x, z: it.slot.z, r: 0.5 * Math.hypot(it.dims.w, it.dims.d) }));
    }
  };
  return api;
}
