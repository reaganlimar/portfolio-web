export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const pad2 = (n) => String(n).padStart(2, '0');

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const chips = (list = [], cls = '') =>
  list.length ? `<div class="chips">${list.map((t) => `<span class="chip ${cls}">${esc(t)}</span>`).join('')}</div>` : '';

export const paragraphs = (list = []) => list.map((p) => `<p>${esc(p)}</p>`).join('');

export function openLink(url) {
  if (/^(mailto|tel):/.test(url)) {
    window.location.href = url;
    return;
  }
  const w = window.open(url, '_blank');
  if (w) w.opener = null;
  else window.location.href = url;
}

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

export function swapIn(el, dir = 1) {
  if (reduced.matches) return;
  el.animate(
    [
      { opacity: 0, transform: `translateX(${3 * dir}%)` },
      { opacity: 1, transform: 'translateX(0)', offset: 0.55 },
      { opacity: 0.6, offset: 0.72 },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 260, easing: 'steps(7, end)' },
  );
}

export function scrollPanel(el, action) {
  if (!el) return false;
  if (action !== 'pageUp' && action !== 'pageDown') return false;
  el.scrollBy({ top: (action === 'pageDown' ? 1 : -1) * el.clientHeight * 0.8, behavior: 'smooth' });
  return true;
}

export function offsetWithin(el, root) {
  let x = 0;
  let y = 0;
  let n = el;
  while (n && n !== root) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent;
  }
  return { x, y };
}
