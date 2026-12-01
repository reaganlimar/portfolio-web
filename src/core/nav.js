import { sfx } from './audio.js';

let lastPointer = 'mouse';
window.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType), true);

export const isTouch = () => lastPointer !== 'mouse';

export function scrollIntoBox(el) {
  const box = el.closest('[data-scroll]');
  if (!box) return;
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const pad = 8;
  if (r.top < b.top) box.scrollTop -= b.top - r.top + pad;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + pad;
  if (r.left < b.left) box.scrollLeft -= b.left - r.left + pad;
  else if (r.right > b.right) box.scrollLeft += r.right - b.right + pad;
}

function spatial(items, from, dir) {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best = -1;
  let bestScore = Infinity;
  items.forEach((el, i) => {
    if (el === from) return;
    const r = el.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax;
    const dy = r.top + r.height / 2 - ay;
    const main = { up: -dy, down: dy, left: -dx, right: dx }[dir];
    if (main <= 4) return;
    const cross = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
    const score = main + cross * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export function createNav(items, opts = {}) {
  const { axis = 'y', wrap = true, start = 0, touchFocusFirst = false, hover = true, onFocus, onSelect } = opts;
  let index = -1;

  const prev = axis === 'x' ? 'left' : 'up';
  const next = axis === 'x' ? 'right' : 'down';

  const nav = {
    items,
    get index() {
      return index;
    },
    get current() {
      return items[index];
    },
    focus(i, { silent = false, source } = {}) {
      if (!items.length) return;
      if (i < 0 || i >= items.length) {
        if (!wrap) return;
        i = (i + items.length) % items.length;
      }
      if (i === index) return;
      const old = items[index];
      if (old) {
        old.classList.remove('is-selected');
        old.setAttribute('aria-selected', 'false');
      }
      index = i;
      const el = items[i];
      el.classList.add('is-selected');
      el.setAttribute('aria-selected', 'true');
      if (document.activeElement !== el) el.focus({ preventScroll: true });
      scrollIntoBox(el);
      if (!silent) sfx.move();
      onFocus?.(el, i, source);
    },
    select() {
      const el = items[index];
      if (el) onSelect?.(el, index);
    },
    handle(action) {
      if (!items.length) return false;
      if (index < 0 && ['up', 'down', 'left', 'right', 'select'].includes(action)) {
        nav.focus(0, { source: 'key' });
        if (action === 'select') nav.select();
        return true;
      }
      if (action === 'select') {
        if (!onSelect) return false;
        nav.select();
        return true;
      }
      if (axis === 'grid' && ['up', 'down', 'left', 'right'].includes(action)) {
        const i = spatial(items, items[index], action);
        if (i >= 0) nav.focus(i, { source: 'key' });
        return true;
      }
      if (action === prev) {
        nav.focus(index - 1, { source: 'key' });
        return true;
      }
      if (action === next) {
        nav.focus(index + 1, { source: 'key' });
        return true;
      }
      return false;
    },
  };

  items.forEach((el, i) => {
    el.setAttribute('aria-selected', 'false');
    el.addEventListener('pointerenter', (e) => {
      if (hover && e.pointerType === 'mouse') nav.focus(i, { source: 'pointer' });
    });
    el.addEventListener('focus', () => nav.focus(i, { silent: true }));
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const wasCurrent = i === index;
      nav.focus(i, { source: 'pointer' });
      if (touchFocusFirst && isTouch() && !wasCurrent) return;
      onSelect?.(el, i);
    });
  });

  if (items.length && start !== null) nav.focus(Math.min(start, items.length - 1), { silent: true });
  return nav;
}
