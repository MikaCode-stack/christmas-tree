// Falling snow (one Points object, recycled bottom to top) and a pooled
// sparkle burst used when presents open and for the ending.
import * as THREE from 'three';
import { makeGlowTexture } from './tree.js';

function makeFlakeTexture() {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSnow({ count, area = 6.5, top = 7.5 }) {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const drift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() * 2 - 1) * area;
    positions[i * 3 + 1] = Math.random() * top;
    positions[i * 3 + 2] = (Math.random() * 2 - 1) * area;
    speeds[i] = 0.22 + Math.random() * 0.35;
    drift[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.075, map: makeFlakeTexture(), transparent: true, depthWrite: false,
    opacity: 0, sizeAttenuation: true, color: '#ffffff'
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;

  let time = 0;
  return {
    points,
    start() { points.visible = count > 0; },
    update(dt) {
      if (!points.visible) return;
      time += dt;
      mat.opacity = Math.min(0.9, mat.opacity + dt * 0.6);
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        positions[k + 1] -= speeds[i] * dt;
        positions[k] += Math.sin(time * 0.6 + drift[i]) * 0.08 * dt;
        positions[k + 2] += Math.cos(time * 0.5 + drift[i]) * 0.06 * dt;
        if (positions[k + 1] < 0) {
          positions[k + 1] = top;
          positions[k] = (Math.random() * 2 - 1) * area;
          positions[k + 2] = (Math.random() * 2 - 1) * area;
        }
      }
      geo.attributes.position.needsUpdate = true;
    }
  };
}

export function createSparkles(max = 160) {
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const base = new Float32Array(max * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.16, map: makeGlowTexture(), vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false
  }));
  points.frustumCulled = false;
  let next = 0;
  let alive = 0;
  const c = new THREE.Color();

  return {
    points,
    get active() { return alive > 0; },
    burst(origin, { count = 24, colors: palette = ['#ffe7a3', '#ffffff', '#ffd06b'], speed = 1.6, up = 1.4, spread = 1 } = {}) {
      for (let n = 0; n < count; n++) {
        const i = next;
        next = (next + 1) % max;
        const a = Math.random() * Math.PI * 2;
        const s = speed * (0.4 + Math.random() * 0.8);
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;
        vel[i * 3] = Math.cos(a) * s * spread;
        vel[i * 3 + 1] = up * (0.5 + Math.random());
        vel[i * 3 + 2] = Math.sin(a) * s * spread;
        maxLife[i] = life[i] = 0.7 + Math.random() * 0.7;
        c.set(palette[n % palette.length]);
        base[i * 3] = c.r; base[i * 3 + 1] = c.g; base[i * 3 + 2] = c.b;
      }
      alive = max;
    },
    update(dt) {
      if (!alive) return;
      let count = 0;
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) {
          colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = 0;
          continue;
        }
        count++;
        life[i] -= dt;
        vel[i * 3 + 1] -= 2.2 * dt;
        positions[i * 3] += vel[i * 3] * dt;
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const k = Math.max(0, life[i] / maxLife[i]);
        const flicker = 0.7 + 0.3 * Math.sin(life[i] * 40 + i);
        colors[i * 3] = base[i * 3] * k * flicker;
        colors[i * 3 + 1] = base[i * 3 + 1] * k * flicker;
        colors[i * 3 + 2] = base[i * 3 + 2] * k * flicker;
      }
      alive = count;
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  };
}
