// Tiny tween helper: tween({ duration, delay, ease, onUpdate }) -> Promise.
// Durations are in seconds. Runs on its own requestAnimationFrame loop.

export const ease = {
  linear: (t) => t,
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.9) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  outBackSoft: (t) => ease.outBack(t, 1.2),
  outBounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3.2) + 1)
};

const active = new Set();
let frame = 0;
let speed = 1;

/** Multiply all tween durations (e.g. 0 skips animations). */
export function setTweenSpeed(s) { speed = s; }

export function tween({ duration = 0.5, delay = 0, ease: easing = ease.outCubic, onUpdate = () => {}, onStart } = {}) {
  return new Promise((resolve) => {
    const d = duration * speed;
    if (d <= 0 && delay * speed <= 0) {
      onStart?.();
      onUpdate(1, 1);
      resolve();
      return;
    }
    active.add({ start: performance.now() + delay * speed * 1000, d: Math.max(d, 0.0001) * 1000, easing, onUpdate, onStart, started: false, resolve });
    if (!frame) frame = requestAnimationFrame(step);
  });
}

export const wait = (seconds) => tween({ duration: 0, delay: seconds });

function step(now) {
  for (const t of active) {
    if (now < t.start) continue;
    if (!t.started) { t.started = true; t.onStart?.(); }
    const p = Math.min(1, (now - t.start) / t.d);
    t.onUpdate(t.easing(p), p);
    if (p >= 1) { active.delete(t); t.resolve(); }
  }
  frame = active.size ? requestAnimationFrame(step) : 0;
}
