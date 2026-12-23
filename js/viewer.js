// Expanded photo with caption: an HTML dialog above the canvas that grows
// out of the polaroid's on-screen position and shrinks back on close.

const OPEN_MS = 520;
const CLOSE_MS = 420;

function loadImage(img, src) {
  return new Promise((resolve) => {
    if (!src) { resolve(false); return; }
    const done = (ok) => { img.onload = img.onerror = null; resolve(ok); };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = src;
    if (img.complete && img.naturalWidth) done(true);
  });
}

function transformFrom(rect, final) {
  if (!rect || !rect.width || !final.width) return 'translate(0, 24px) scale(0.92)';
  const s = Math.max(0.05, rect.width / final.width);
  const dx = rect.left + rect.width / 2 - (final.left + (final.width * s) / 2);
  const dy = rect.top + rect.height / 2 - (final.top + (final.height * s) / 2);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

const afterTransition = (el, ms) => new Promise((resolve) => {
  let done = false;
  const finish = () => { if (!done) { done = true; el.removeEventListener('transitionend', onEnd); resolve(); } };
  const onEnd = (e) => { if (e.target === el && e.propertyName === 'transform') finish(); };
  el.addEventListener('transitionend', onEnd);
  setTimeout(finish, ms + 80);
});

export function createViewer({ root, reducedMotion, onOpened, onClosing, onClosed }) {
  const card = root.querySelector('.viewer__card');
  const img = root.querySelector('.viewer__img');
  const missing = root.querySelector('.viewer__missing');
  const missingName = missing.querySelector('code');
  const caption = root.querySelector('.viewer__caption');
  const closeBtn = root.querySelector('.viewer__close');

  let isOpen = false;
  let busy = false;
  let closing = false;
  let current = null;
  let lastFocus = null;
  let historyPushed = false;
  let ignorePop = 0;
  let pendingBack = Promise.resolve();

  function pushHistory() {
    try {
      history.pushState({ treeViewer: true }, '');
      historyPushed = true;
    } catch { historyPushed = false; }
  }

  // Closing any way other than "back" removes our history entry, and the
  // popstate that this triggers must be ignored.
  const popWaiters = [];
  function popHistory() {
    if (!historyPushed) return;
    historyPushed = false;
    ignorePop++;
    pendingBack = new Promise((resolve) => {
      const finish = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        const k = popWaiters.indexOf(finish);
        if (k >= 0) { popWaiters.splice(k, 1); ignorePop = Math.max(0, ignorePop - 1); }
        resolve();
      }, 600);
      popWaiters.push(finish);
    });
    history.back();
  }

  window.addEventListener('popstate', () => {
    if (ignorePop > 0) {
      ignorePop--;
      popWaiters.shift()?.();
      return;
    }
    if (isOpen && historyPushed) {
      historyPushed = false;
      close('popstate');
    }
  });

  async function open({ src, alt, text, fromRect, getReturnRect }) {
    if (isOpen) return false;
    isOpen = true;
    busy = true;
    current = { getReturnRect };
    lastFocus = document.activeElement;
    await pendingBack;
    pushHistory();

    caption.textContent = text || '';
    caption.hidden = !text;
    img.alt = alt || '';
    img.hidden = true;
    missing.hidden = true;
    const ok = await loadImage(img, src);
    if (!isOpen || closing) return false; // closed by the back gesture while loading
    if (ok) {
      try { await img.decode(); } catch { /* already displayable */ }
      img.hidden = false;
    } else {
      missingName.textContent = (src || '').replace(/^\.\//, '') || 'no photo set in config.js';
      missing.hidden = false;
    }

    root.hidden = false;
    card.style.transition = 'none';
    card.style.transform = 'none';
    card.style.opacity = '1';
    caption.scrollTop = 0;
    caption.tabIndex = caption.scrollHeight > caption.clientHeight + 2 ? 0 : -1;
    const final = card.getBoundingClientRect();
    if (reducedMotion) {
      card.style.opacity = '0';
    } else {
      card.style.transform = transformFrom(fromRect, final);
      card.style.opacity = '0.4';
    }
    void card.offsetWidth;
    requestAnimationFrame(() => {
      root.classList.add('is-open');
      card.style.transition = reducedMotion
        ? 'opacity 0.22s ease'
        : `transform ${OPEN_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1.05), opacity 0.22s ease`;
      card.style.transform = 'none';
      card.style.opacity = '1';
    });
    closeBtn.focus({ preventScroll: true });
    await afterTransition(card, reducedMotion ? 220 : OPEN_MS);
    busy = false;
    if (isOpen && !closing) onOpened?.();
    return true;
  }

  async function close(reason = 'button') {
    if (!isOpen || closing) return;
    closing = true;
    if (reason !== 'popstate') popHistory();
    onClosing?.();
    // Let the 3D view render a fresh frame before measuring where to fly back to
    await new Promise((r) => requestAnimationFrame(() => r()));
    const final = (() => {
      const t = card.style.transform;
      card.style.transition = 'none';
      card.style.transform = 'none';
      const r = card.getBoundingClientRect();
      card.style.transform = t;
      void card.offsetWidth;
      return r;
    })();
    const target = current?.getReturnRect?.();
    root.classList.remove('is-open');
    card.style.transition = reducedMotion
      ? 'opacity 0.2s ease'
      : `transform ${CLOSE_MS}ms cubic-bezier(0.5, 0, 0.75, 0.2), opacity ${CLOSE_MS}ms cubic-bezier(0.7, 0, 0.9, 0.4)`;
    if (!reducedMotion) card.style.transform = transformFrom(target, final);
    card.style.opacity = '0';
    await afterTransition(card, reducedMotion ? 200 : CLOSE_MS);
    root.hidden = true;
    card.style.transition = 'none';
    card.style.transform = 'none';
    img.removeAttribute('src');
    isOpen = false;
    closing = false;
    busy = false;
    const back = lastFocus;
    lastFocus = null;
    if (back && back !== document.body && document.contains(back) && !back.closest('[hidden]')) {
      back.focus({ preventScroll: true });
    }
    onClosed?.(reason);
  }

  closeBtn.addEventListener('click', () => close('button'));
  root.addEventListener('click', (e) => {
    if (busy) return; // ignore the click that can follow the tap that opened it
    if (e.target.closest('[data-close]')) close('backdrop');
  });
  root.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close('escape');
      return;
    }
    if (e.key === 'Tab') {
      const items = [...root.querySelectorAll('button, [tabindex="0"]')].filter((el) => !el.hidden);
      if (!items.length) return;
      const first = items[0], lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
      else if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  });
  // Escape should work even if focus somehow left the dialog
  document.addEventListener('keydown', (e) => {
    if (isOpen && e.key === 'Escape' && !root.contains(document.activeElement)) close('escape');
  });

  return {
    open,
    close,
    get isOpen() { return isOpen; }
  };
}
