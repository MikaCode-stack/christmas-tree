// Tree, baubles, fairy lights and star. Everything is generated from code,
// with a seeded random generator so the tree looks the same on every visit.
import * as THREE from 'three';

export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TIER_COUNT = 7;
const BASE_Y = 0.42;
const TIER_STEP = 0.43;
const BASE_RADIUS = 1.3;

export const TREE_SIZE = {
  radius: BASE_RADIUS + 0.06,  // widest point, including scallops
  starY: BASE_Y + (TIER_COUNT - 1) * TIER_STEP + 0.72 + 0.12,
  height: 4.05
};

const LIGHT_PALETTES = {
  warm: ['#ffcf7a', '#ffd98f', '#ffc46b'],
  multicolor: ['#ff5b57', '#ffd45c', '#5bc8ff', '#7ce38b', '#ff8fd0'],
  ice: ['#d8efff', '#a9d6ff', '#ffffff']
};

const BAUBLE_COLORS = ['#b3262e', '#e3b04b', '#f3ede2', '#86b5d4'];

function tierSpec(i) {
  const t = i / (TIER_COUNT - 1);
  return {
    y: BASE_Y + i * TIER_STEP,
    height: 1.02 - t * 0.3,
    radius: BASE_RADIUS * (1 - t * 0.79),
    scallops: Math.round(13 - t * 6),
    droop: 0.16 - t * 0.07
  };
}

// Radius of a tier's smooth surface at local height y (0 = bottom edge).
function tierRadiusAt(spec, y) {
  const s = THREE.MathUtils.clamp(y / spec.height, 0, 1);
  return spec.radius * Math.pow(1 - s, 0.92);
}

// Outer radius of the whole tree at a world height (max over tiers).
export function treeRadiusAt(worldY) {
  let r = 0;
  for (let i = 0; i < TIER_COUNT; i++) {
    const spec = tierSpec(i);
    const local = worldY - spec.y;
    if (local >= 0 && local <= spec.height) r = Math.max(r, tierRadiusAt(spec, local));
  }
  return r;
}

function buildTierGeometry(spec, rand, baseColor, tierIndex) {
  const seg = 96;
  const phase = rand() * Math.PI * 2;
  // Profile from the underside, out to the scalloped rim, then up to the tip.
  const profile = [
    { r: 0.12, y: 0.22, under: 1 },
    { r: 0.55, y: 0.06, under: 1 },
    { r: 0.92, y: 0.0, under: 0.6, rim: 0.6 },
    { r: 1.0, y: 0.0, rim: 1 },
    { r: null, y: 0.06, rim: 0.55 },
    { r: null, y: 0.2, rim: 0.12 },
    { r: null, y: 0.38 },
    { r: null, y: 0.56 },
    { r: null, y: 0.74 },
    { r: null, y: 0.9 }
  ];
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  const hsl = {};
  baseColor.getHSL(hsl);
  const tierShade = (rand() - 0.5) * 0.05 + (tierIndex % 2 ? 0.015 : -0.01);

  for (const p of profile) {
    const localY = p.y * spec.height;
    const rSmooth = p.r === null ? tierRadiusAt(spec, localY) : p.r * spec.radius;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const lobe = Math.sqrt(Math.abs(Math.sin((a * spec.scallops) / 2 + phase)));
      const rim = p.rim || 0;
      const jitter = 1 + (rand() - 0.5) * 0.035;
      const r = rSmooth * (1 + rim * 0.07 * lobe) * jitter;
      const y = localY - rim * spec.droop * lobe + (p.under ? 0 : (rand() - 0.5) * 0.012);
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      let l = hsl.l + tierShade + rim * lobe * 0.06 + p.y * 0.05 + (rand() - 0.5) * 0.035;
      if (p.under) l *= 0.55;
      color.setHSL(hsl.h + (rand() - 0.5) * 0.012, Math.min(1, hsl.s * (p.under ? 0.8 : 1.0)), THREE.MathUtils.clamp(l, 0.04, 0.6));
      colors.push(color.r, color.g, color.b);
    }
  }
  // Tip vertex
  positions.push(0, spec.height, 0);
  color.setHSL(hsl.h, hsl.s, Math.min(0.6, hsl.l + 0.07));
  colors.push(color.r, color.g, color.b);

  const index = [];
  const rows = profile.length;
  for (let r = 0; r < rows - 1; r++) {
    for (let j = 0; j < seg; j++) {
      const a = r * seg + j;
      const b = r * seg + ((j + 1) % seg);
      const c = (r + 1) * seg + j;
      const d = (r + 1) * seg + ((j + 1) % seg);
      index.push(a, c, b, b, c, d);
    }
  }
  const tip = rows * seg;
  const last = (rows - 1) * seg;
  for (let j = 0; j < seg; j++) index.push(last + j, tip, last + ((j + 1) % seg));
  // Close the underside centre
  const centre = positions.length / 3;
  positions.push(0, 0.24 * spec.height, 0);
  colors.push(colors[0], colors[1], colors[2]);
  for (let j = 0; j < seg; j++) index.push(centre, j, (j + 1) % seg);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function makeGlowTexture(inner = 'rgba(255,255,255,1)', size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function starShape(outer, inner) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export function createTree(cfg) {
  const rand = mulberry32(20241225);
  const group = new THREE.Group();
  group.name = 'tree';
  const baseColor = new THREE.Color(cfg.tree.color);

  // Trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.21, 0.62, 18),
    new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.9 })
  );
  trunk.position.y = 0.31;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  const trunkPivot = new THREE.Group();
  trunkPivot.add(trunk);
  group.add(trunkPivot);

  // Foliage tiers
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const tiers = [];
  for (let i = 0; i < TIER_COUNT; i++) {
    const spec = tierSpec(i);
    const pivot = new THREE.Group();
    pivot.position.y = spec.y;
    pivot.rotation.y = rand() * Math.PI * 2;
    const mesh = new THREE.Mesh(buildTierGeometry(spec, rand, baseColor, i), foliageMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    group.add(pivot);
    tiers.push(pivot);
  }

  // Baubles: placed just above each tier's rim, where the next tier doesn't cover them
  const placements = [];
  for (let i = 0; i < TIER_COUNT; i++) {
    const spec = tierSpec(i);
    const count = Math.max(2, Math.round(spec.radius * 4.6));
    const offset = rand() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = offset + (k / count) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const localY = 0.05 + rand() * (i === TIER_COUNT - 1 ? 0.3 : 0.17);
      const size = THREE.MathUtils.lerp(0.095, 0.07, i / (TIER_COUNT - 1)) * (0.9 + rand() * 0.2);
      const r = tierRadiusAt(spec, localY) + size * 0.35;
      placements.push({ x: Math.cos(a) * r, y: spec.y + localY, z: Math.sin(a) * r, size, tier: i });
    }
  }
  const bCount = placements.length;
  const baubleGeo = new THREE.SphereGeometry(1, 20, 14);
  const baubleMat = new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.35 });
  const baubles = new THREE.InstancedMesh(baubleGeo, baubleMat, bCount);
  const capGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.4, 10);
  const capMat = new THREE.MeshStandardMaterial({ color: '#d8b25c', roughness: 0.35, metalness: 0.8 });
  const caps = new THREE.InstancedMesh(capGeo, capMat, bCount);
  baubles.castShadow = true;
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  placements.forEach((p, i) => {
    p.color = BAUBLE_COLORS[Math.floor(rand() * BAUBLE_COLORS.length)];
    baubles.setColorAt(i, col.set(p.color));
  });
  baubles.instanceColor.needsUpdate = true;
  const ornaments = { baubles, caps, placements, scale: 0 };
  ornaments.update = (progressPerItem) => {
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const pos = new THREE.Vector3();
    placements.forEach((p, i) => {
      const k = progressPerItem(i, p);
      s.setScalar(Math.max(k, 0.0001) * p.size);
      pos.set(p.x, p.y, p.z);
      m.compose(pos, q, s);
      baubles.setMatrixAt(i, m);
      pos.y += p.size * 0.98 * k;
      m.compose(pos, q, s);
      caps.setMatrixAt(i, m);
    });
    baubles.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
  };
  ornaments.update(() => 1);
  baubles.frustumCulled = false;
  caps.frustumCulled = false;
  group.add(baubles, caps);

  // Fairy lights spiralling up the tree
  const palette = LIGHT_PALETTES[cfg.tree.lights] || LIGHT_PALETTES.warm;
  const lightCount = 78;
  const turns = 5.2;
  const lightGeo = new THREE.SphereGeometry(0.032, 8, 6);
  const lightMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const bulbs = new THREE.InstancedMesh(lightGeo, lightMat, lightCount);
  const glowPositions = new Float32Array(lightCount * 3);
  const glowColors = new Float32Array(lightCount * 3);
  const lights = [];
  const bottomY = BASE_Y + 0.12;
  const topY = BASE_Y + (TIER_COUNT - 1) * TIER_STEP + 0.5;
  for (let i = 0; i < lightCount; i++) {
    const u = i / (lightCount - 1);
    const y = bottomY + u * (topY - bottomY);
    const a = u * turns * Math.PI * 2;
    const r = treeRadiusAt(y) + 0.035;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    m.makeTranslation(x, y, z);
    bulbs.setMatrixAt(i, m);
    glowPositions.set([x, y, z], i * 3);
    lights.push({ u, base: new THREE.Color(palette[i % palette.length]), phase: rand() * Math.PI * 2, speed: 1.2 + rand() * 2.2 });
    bulbs.setColorAt(i, col.setRGB(0, 0, 0));
  }
  bulbs.frustumCulled = false;
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPositions, 3));
  glowGeo.setAttribute('color', new THREE.BufferAttribute(glowColors, 3));
  const glowTex = makeGlowTexture();
  const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({
    size: 0.34, map: glowTex, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, sizeAttenuation: true
  }));
  glow.frustumCulled = false;
  group.add(bulbs, glow);

  const fairy = {
    on: 0, // 0..1, lights switch on from bottom to top
    twinkle: true,
    update(t) {
      for (let i = 0; i < lightCount; i++) {
        const L = lights[i];
        const lit = THREE.MathUtils.clamp((this.on * 1.15 - L.u) * 8, 0, 1);
        const tw = this.twinkle ? 0.62 + 0.38 * Math.sin(t * L.speed + L.phase) : 1;
        const k = lit * tw;
        // Unlit bulbs stay a soft, dim version of their colour
        col.copy(L.base).multiplyScalar(0.3 + 1.3 * k);
        bulbs.setColorAt(i, col);
        glowColors[i * 3] = L.base.r * k * 0.85;
        glowColors[i * 3 + 1] = L.base.g * k * 0.85;
        glowColors[i * 3 + 2] = L.base.b * k * 0.85;
      }
      bulbs.instanceColor.needsUpdate = true;
      glowGeo.attributes.color.needsUpdate = true;
    }
  };
  fairy.update(0);

  // Star
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.3, 0.13), {
    depth: 0.07, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 3, curveSegments: 1
  });
  starGeo.center();
  const starColor = new THREE.Color(cfg.tree.starColor);
  const starMat = new THREE.MeshStandardMaterial({
    color: starColor, emissive: starColor.clone().multiplyScalar(0.45), metalness: 0.45, roughness: 0.28
  });
  const star = new THREE.Group();
  const starMesh = new THREE.Mesh(starGeo, starMat);
  starMesh.castShadow = true;
  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(), color: starColor, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.85
  }));
  starGlow.scale.setScalar(1.5);
  star.add(starMesh, starGlow);
  star.position.y = TREE_SIZE.starY;
  group.add(star);

  return { group, trunkPivot, tiers, ornaments, fairy, star, starMesh, starGlow };
}
