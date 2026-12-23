// 2D version for devices without WebGL (or with ?fallback=1): an SVG tree
// above a grid of presents that open the same photo viewer.

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, ns) {
  const node = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function scallopTier(cx, topY, bottomY, halfW, lobes) {
  const left = cx - halfW;
  const step = (halfW * 2) / lobes;
  let d = `M${cx} ${topY} L${left} ${bottomY}`;
  for (let i = 0; i < lobes; i++) {
    const x0 = left + i * step;
    d += ` Q${x0 + step / 2} ${bottomY + step * 0.55} ${x0 + step} ${bottomY}`;
  }
  return d + ' Z';
}

function buildTree(cfg) {
  const svg = el('svg', { viewBox: '0 0 200 236', class: 'fallback__tree', 'aria-hidden': 'true' }, SVG_NS);
  const green = cfg.tree.color;
  svg.append(el('ellipse', { cx: 100, cy: 226, rx: 78, ry: 8, fill: 'rgba(30,50,60,0.12)' }, SVG_NS));
  svg.append(el('rect', { x: 92, y: 196, width: 16, height: 30, rx: 3, fill: '#6b4226' }, SVG_NS));
  const tiers = [
    { top: 96, bottom: 200, w: 82, lobes: 7 },
    { top: 66, bottom: 160, w: 66, lobes: 6 },
    { top: 40, bottom: 122, w: 50, lobes: 5 },
    { top: 18, bottom: 84, w: 34, lobes: 4 }
  ];
  tiers.forEach((t, i) => {
    const path = el('path', { d: scallopTier(100, t.top, t.bottom, t.w, t.lobes), fill: green }, SVG_NS);
    path.style.filter = `brightness(${1 + i * 0.06})`;
    svg.append(path);
  });
  const baubles = [[70, 188, '#b3262e'], [128, 192, '#e3b04b'], [100, 176, '#f3ede2'], [82, 146, '#86b5d4'], [120, 150, '#b3262e'], [96, 112, '#e3b04b'], [112, 76, '#b3262e'], [88, 84, '#86b5d4']];
  baubles.forEach(([x, y, c]) => svg.append(el('circle', { cx: x, cy: y, r: 5.5, fill: c }, SVG_NS)));
  const lightColor = { warm: '#ffcf7a', multicolor: '#ff7a7a', ice: '#d8efff' }[cfg.tree.lights] || '#ffcf7a';
  for (let i = 0; i < 26; i++) {
    const u = i / 25;
    const y = 190 - u * 160;
    const half = 74 * (1 - u * 0.8);
    const x = 100 + Math.sin(u * Math.PI * 9) * half * 0.85;
    const c = el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 2.6, fill: lightColor, class: 'fb-twinkle' }, SVG_NS);
    c.style.animationDelay = `${(i * 0.37) % 2.4}s`;
    svg.append(c);
  }
  const star = el('path', { d: 'M100 2 L105 14 L118 14 L108 22 L112 34 L100 27 L88 34 L92 22 L82 14 L95 14 Z', fill: cfg.tree.starColor, stroke: 'rgba(0,0,0,0.12)', 'stroke-width': 1 }, SVG_NS);
  svg.append(star);
  return svg;
}

export function createFallback({ root, cfg, photos, opened, onActivate }) {
  root.textContent = '';
  const inner = el('div', { class: 'fallback__inner' });
  inner.append(buildTree(cfg));
  const grid = el('ul', { class: 'fallback__grid', 'aria-label': 'Presents' });
  const buttons = cfg.gifts.map((gift, i) => {
    const li = el('li');
    const btn = el('button', { type: 'button', class: 'fb-gift' });
    btn.style.setProperty('--paper-color', gift.paper);
    btn.style.setProperty('--ribbon-color', gift.ribbon);
    const photo = el('span', { class: 'fb-gift__photo', 'aria-hidden': 'true' });
    const thumbSlot = el('span');
    photo.append(thumbSlot);
    Promise.resolve(photos[i]).then((res) => {
      if (res && res.ok) {
        const img = el('img', { alt: '', src: gift.photo });
        img.style.objectPosition = gift.focus === 'center' ? '50% 50%' : gift.focus;
        thumbSlot.replaceWith(img);
      }
    });
    const label = el('span', { class: 'visually-hidden' });
    btn.append(el('span', { class: 'fb-gift__box' }), el('span', { class: 'fb-gift__lid' }), photo, label);
    btn.addEventListener('click', () => onActivate(i));
    li.append(btn);
    grid.append(li);
    return { btn, label, photo };
  });
  inner.append(grid);
  root.append(inner);

  function setLabel(i) {
    const b = buttons[i];
    b.label.textContent = b.btn.classList.contains('is-open')
      ? `View photo ${i + 1}${cfg.gifts[i].alt ? `: ${cfg.gifts[i].alt}` : ''}`
      : `Open present ${i + 1}`;
  }
  buttons.forEach((b, i) => {
    if (opened.has(i)) b.btn.classList.add('is-open');
    setLabel(i);
  });

  return {
    show() {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.add('is-visible'));
    },
    openGift(i) {
      buttons[i].btn.classList.add('is-open');
      setLabel(i);
      return new Promise((r) => setTimeout(r, 450));
    },
    getScreenRect(i) {
      const b = buttons[i];
      const target = b.btn.classList.contains('is-open') ? b.photo : b.btn;
      const r = target.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    focusFirst() { buttons[0]?.btn.focus({ preventScroll: true }); }
  };
}
