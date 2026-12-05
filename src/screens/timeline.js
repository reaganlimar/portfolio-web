import { careerMap } from '../config/career-map.js';
import { createNav } from '../core/nav.js';
import { icons, pad } from '../ui/icons.js';
import { chips, esc, pad2, scrollPanel } from './util.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarse = window.matchMedia('(pointer: coarse)');
// The card waits this long on entry, while the markers pop up.
const INTRO = 520;
let uid = 0;

const mail =
  '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.8 6.6 12 13l8.2-6.4" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';

const TYPE_LABEL = { team: 'Team Project', open: 'Open to work', education: 'Education' };
const typeLabel = (e) => TYPE_LABEL[e.type.toLowerCase()] || e.type;
// The open slot has no card of its own: selecting it goes straight to its action (Contact).
const hasCard = (e) => e.type !== 'Open';
const statusOf = (e) => (e.type === 'Open' ? 'open' : /present|now/i.test(e.period) ? 'live' : 'done');
const MEDAL = {
  done: (e) => ['Event complete', e.period, typeLabel(e)],
  live: (e) => ['In progress', e.period, typeLabel(e)],
  open: () => ['Available now', 'Open to internships', 'Get in touch'],
};
const ROW_ICON = {
  done: `<span class="cnav-ico cnav-ico--done">${icons.check}</span>`,
  live: '<span class="cnav-ico cnav-ico--live"><i></i></span>',
  open: `<span class="cnav-ico cnav-ico--open">${mail}</span>`,
};

// Interstate-style route shield: notched top, red cap, blue body, white rim.
const SHIELD = 'M50 10C38 2 19 1 7 6L5 30c0 33 17 57 45 73 28-16 45-40 45-73L93 6C81 1 62 2 50 10z';
const shield = (n, fill) =>
  `<svg class="cnav-shield" viewBox="-6 -6 112 118" aria-hidden="true"><path class="cnav-shield-rim" d="${SHIELD}"/><path d="${SHIELD}" transform="translate(50 52) scale(.8) translate(-50 -52)" fill="url(#${fill})"/><text x="50" y="85">${n}</text></svg>`;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const num = (v) => Math.round(v * 100) / 100;
export function timelineScreen(ctx) {
  const map = careerMap;
  const [W, H] = map.size;
  const MAX = map.maxZoom || 2;
  const byId = new Map(ctx.data.map((e) => [e.id, e]));
  const placed = map.stops.filter((s) => byId.has(s.id));
  const list = [...placed.map((s) => byId.get(s.id)), ...ctx.data.filter((e) => !placed.some((s) => s.id === e.id))];
  const stopOf = list.map((e) => placed.find((s) => s.id === e.id) || null);
  const st = ctx.state;
  const fill = `cnav-shield-fill-${++uid}`;

  let nav;
  let root;
  let viewport;
  let layer;
  let card;
  let leader;
  let ro;
  let pins = [];
  let zoomIn;
  let zoomOut;
  // The map is laid out at the scale that just covers the view (`k0`), then zoomed by `z` and
  // moved by `tx`/`ty` (view pixels).
  let k0 = 1;
  let z = 1;
  let tx = 0;
  let ty = 0;
  let cw = 0;
  let ch = 0;
  // Where the selected marker sits in the view, and which side of it the card opens on.
  let cur = -1;
  let pinAt = null;
  let side = 'left';
  let coverTimer = 0;
  let popTimer = 0;
  let hold = null;
  // The card only shows while the pointer is on a marker, a list row or the card itself, or after a
  // key press or tap picked an event (those have no hover).
  let open = false;
  let hideTimer = 0;
  // Pointer position, now and when the selection last changed. Moving the map slides markers under
  // a resting cursor and the browser reports that as a hover, so a marker only counts as hovered
  // once the pointer has moved since.
  let px = NaN;
  let py = NaN;
  let fx = NaN;
  let fy = NaN;
  const track = (e) => {
    px = e.clientX;
    py = e.clientY;
  };

  const hints = (e) => ['change', ...(e?.action ? [{ key: 'select', label: e.action.label }] : []), 'back'];
  const count = (i) => `${pad2(i + 1)}/${pad2(list.length)}`;

  let hover;
  let leave;
  const reveal = (i) => {
    if (!open && nav?.index === i) focusEvent(i);
  };

  const act = (i) => {
    const e = list[i];
    if (!e?.action) return;
    ctx.sfx.select();
    ctx.bg.boost(0.6);
    ctx.go(e.action.route);
  };

  // The card is 36u wide, so it doubles as a ruler for the page's unit.
  const unit = () => card.offsetWidth / 36;
  // On phones the card is docked under the map instead of floating over it.
  const docked = () => getComputedStyle(card).position === 'static';

  // The page may be scaled as a whole, so convert screen pixels to the map's own.
  const local = (x, y) => {
    const r = viewport.getBoundingClientRect();
    const s = r.width / viewport.offsetWidth || 1;
    return [(x - r.left) / s - viewport.clientLeft, (y - r.top) / s - viewport.clientTop];
  };

  function apply(mode = 'smooth') {
    const s = k0 * z;
    tx = clamp(tx, cw - W * s, 0);
    ty = clamp(ty, ch - H * s, 0);
    layer.dataset.move = mode;
    layer.style.transform = `translate(${num(tx)}px, ${num(ty)}px) scale(${Math.round(z * 1e4) / 1e4})`;
    layer.style.setProperty('--iz', Math.round((1 / z) * 1e4) / 1e4);
    zoomIn.disabled = z >= MAX - 0.01;
    zoomOut.disabled = z <= 1.01;
    const at = stopOf[cur]?.at;
    pinAt = at ? [tx + at[0] * s, ty + at[1] * s] : null;
  }

  // Visitor zooms keep the card docked to its marker.
  function zoomAt(f, sx, sy, mode) {
    const nz = clamp(z * f, 1, MAX);
    const mx = (sx - tx) / (k0 * z);
    const my = (sy - ty) / (k0 * z);
    z = nz;
    tx = sx - mx * k0 * z;
    ty = sy - my * k0 * z;
    apply(mode);
    if (open) placeCard({ animate: false });
  }

  // Open the card on the side of the marker that needs the least zoom to fit it, then move the map
  // (zooming in only as far as that takes) so the marker sits clear of the card.
  function camera(i, mode) {
    const at = stopOf[i]?.at;
    if (!at) return apply(mode);
    const [x, y] = at;
    let s = k0 * z;
    if (docked()) {
      tx = cw / 2 - x * s;
      ty = ch / 2 - y * s;
      return apply(mode);
    }
    const u = unit();
    const room = card.offsetWidth + u * 6.2;
    const m = u * 4;
    const bx = tx + x * s;
    const by = ty + y * s;
    const needL = Math.max(s, room / Math.max(x, 1));
    const needR = Math.max(s, room / Math.max(W - x, 1));
    const left = needL < needR || (needL === needR && bx > cw / 2);
    side = left ? 'left' : 'right';
    root.dataset.card = side;
    s = clamp(left ? needL : needR, k0, k0 * MAX);
    z = s / k0;
    const sx = left ? clamp(bx, room, cw - m) : clamp(bx, m, cw - room);
    const sy = clamp(by, u * 6, ch - u * 6);
    tx = sx - x * s;
    ty = sy - y * s;
    apply(mode);
  }

  // `wait` holds the leader line and the fade of whatever the card covers until the card shows.
  function placeCard({ animate = true, wait = 0 } = {}) {
    clearTimeout(coverTimer);
    const logo = root.querySelector('.cnav-logo');
    const overlays = [logo, root.querySelector('.cnav-hint')];
    overlays.forEach((el) => el.classList.remove('is-covered'));
    if (docked()) {
      leader.classList.add('is-hidden');
      return;
    }
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const u = unit();
    const pad = u * 0.6;
    const p = pinAt || [cw / 2, ch / 2];
    const left = side === 'left';
    const x = clamp(pinAt ? (left ? p[0] - u * 5 - w : p[0] + u * 5) : (cw - w) / 2, pad, cw - w - pad);
    // Stay below the map title when there is room to. Whatever the card still covers fades out.
    const logoBottom = logo.offsetTop + logo.offsetHeight + u * 0.5;
    const top = x < logo.offsetLeft + logo.offsetWidth && h <= ch - logoBottom - pad ? logoBottom : pad;
    const y = clamp(p[1] - h * 0.38, top, ch - h - pad);
    card.style.left = `${num(x)}px`;
    card.style.top = `${num(y)}px`;
    const hide = overlays.map((el) => x < el.offsetLeft + el.offsetWidth && x + w > el.offsetLeft && y < el.offsetTop + el.offsetHeight && y + h > el.offsetTop);
    const cover = () => overlays.forEach((el, j) => el.classList.toggle('is-covered', hide[j]));
    if (wait && !reduced.matches) coverTimer = setTimeout(cover, wait);
    else cover();
    // The leader line only shows while its marker is on the map and clear of the card.
    const r = u * 2.6;
    const sx = left ? p[0] - r : p[0] + r;
    const seen = pinAt && p[0] > 0 && p[0] < cw && p[1] > 0 && p[1] < ch && (left ? sx > x + w + u : sx < x - u);
    leader.classList.toggle('is-hidden', !seen);
    if (!seen) return;
    const ex = left ? x + w : x;
    const ey = clamp(p[1], y + u * 2.4, y + h - u * 2.4);
    const mx = left ? ex + u * 1.6 : ex - u * 1.6;
    const line = leader.querySelector('polyline');
    const dot = leader.querySelector('circle');
    const end = leader.querySelector('rect');
    line.setAttribute('points', `${num(sx)},${num(p[1])} ${num(mx)},${num(ey)} ${num(ex)},${num(ey)}`);
    dot.setAttribute('cx', num(sx));
    dot.setAttribute('cy', num(p[1]));
    end.setAttribute('x', num(ex - u * 0.45));
    end.setAttribute('y', num(ey - u * 0.45));
    line.style.strokeDasharray = '';
    if (animate && !reduced.matches) {
      // Drawn once the map has nearly arrived, so the line ends on the marker.
      const l = Math.hypot(mx - sx, ey - p[1]) + Math.abs(ex - mx);
      line.style.strokeDasharray = `${num(l)}`;
      const delay = wait || 360;
      line.animate([{ strokeDashoffset: -l }, { strokeDashoffset: 0 }], { duration: 200, delay, easing: 'steps(6, end)', fill: 'backwards' });
      dot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: delay + 160, fill: 'backwards' });
    }
  }

  function renderCard(i) {
    const e = list[i];
    card.dataset.status = statusOf(e);
    card.innerHTML = `
      <header class="cnav-card-head">
        <span class="cnav-card-cp">${count(i)}</span>
        <span class="cnav-card-when">${esc(e.period)}</span>
        <span class="badge badge--${esc(e.type.toLowerCase())}">${esc(typeLabel(e))}</span>
      </header>
      <div class="cnav-card-body" data-scroll tabindex="-1">
        <h2 class="cnav-card-title">${esc(e.role)}</h2>
        <p class="cnav-card-org">${esc(e.org)}${e.location && !e.org.includes(e.location) ? ` <small>· ${esc(e.location)}</small>` : ''}</p>
        <p>${esc(e.summary)}</p>
        ${e.highlights?.length ? `<ul class="checks">${e.highlights.map((h) => `<li>${icons.check}<span>${esc(h)}</span></li>`).join('')}</ul>` : ''}
        ${e.skills?.length ? chips(e.skills) : ''}
        ${e.action ? `<button class="btn btn--primary" type="button" data-act>${pad.cross}<span>${esc(e.action.label)}</span></button>` : ''}
      </div>`;
  }

  function popCard() {
    if (reduced.matches) return;
    card.animate(
      [
        { opacity: 0, transform: 'scale(0.94, 0.08)' },
        { opacity: 1, transform: 'scale(1.01, 1.02)', offset: 0.6 },
        { opacity: 0.7, offset: 0.78 },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 240, easing: 'steps(6, end)' },
    );
  }

  function setMedal(e) {
    const text = MEDAL[statusOf(e)](e)
      .map((t) => `<span>${esc(t)}</span><span class="cnav-medal-sep">◆</span>`)
      .join('');
    const track = root.querySelector('.cnav-medal-track');
    track.innerHTML = text.repeat(4);
    track.dataset.status = statusOf(e);
  }

  function layout() {
    const nw = viewport.clientWidth;
    const nh = viewport.clientHeight;
    if (!nw || !nh) return;
    // Keep whatever map point sat in the middle of the view there.
    let cx;
    let cy;
    if (cw) {
      cx = (cw / 2 - tx) / (k0 * z);
      cy = (ch / 2 - ty) / (k0 * z);
    } else {
      const xs = placed.map((s) => s.at[0]);
      const ys = placed.map((s) => s.at[1]);
      cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : W / 2;
      cy = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : H / 2;
    }
    cw = nw;
    ch = nh;
    k0 = Math.max(cw / W, ch / H);
    layer.style.width = `${num(W * k0)}px`;
    layer.style.height = `${num(H * k0)}px`;
    tx = cw / 2 - cx * k0 * z;
    ty = ch / 2 - cy * k0 * z;
    leader.setAttribute('viewBox', `0 0 ${num(cw)} ${num(ch)}`);
    if (cur < 0 || !open) return apply('instant');
    camera(cur, 'instant');
    placeCard({ animate: false });
  }

  function setOpen(on) {
    clearTimeout(hideTimer);
    if (open === on) return;
    open = on;
    root.classList.toggle('is-card-open', on);
    if (on) return;
    // The map's hint and zoom buttons go back to where they started.
    root.dataset.card = 'left';
    clearTimeout(coverTimer);
    clearTimeout(popTimer);
    hold?.cancel();
    leader.classList.add('is-hidden');
    root.querySelectorAll('.is-covered').forEach((el) => el.classList.remove('is-covered'));
  }

  // The card keeps itself open, and so does a marker-high strip from the card to its marker: opening
  // the card can slide the marker aside, leaving the pointer on that strip.
  function overCard(x, y) {
    const c = card.getBoundingClientRect();
    if (x >= c.left && x <= c.right && y >= c.top && y <= c.bottom) return true;
    const p = pins[cur]?.getBoundingClientRect();
    if (!p) return false;
    const v = viewport.getBoundingClientRect();
    const l = Math.max(Math.min(c.left, p.left), v.left);
    const r = Math.min(Math.max(c.right, p.right), v.right);
    return x >= l && x <= r && y >= p.top && y <= p.bottom;
  }

  function focusEvent(i, { intro = false, show = true } = {}) {
    st.index = i;
    cur = i;
    fx = px;
    fy = py;
    const e = list[i];
    ctx.info(e.summary);
    ctx.setHints(hints(e));
    pins.forEach((p, j) => p?.classList.toggle('is-active', j === i));
    setMedal(e);
    root.classList.toggle('is-no-card', !hasCard(e));
    if (!hasCard(e)) return setOpen(false);
    renderCard(i);
    // On phones the card sits under the map, so it always shows.
    if (!show && !docked()) return setOpen(false);
    setOpen(true);
    camera(i, intro ? 'instant' : 'smooth');
    placeCard({ wait: intro ? INTRO : 0 });
    clearTimeout(popTimer);
    hold?.cancel();
    if (intro && !reduced.matches) {
      hold = card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: INTRO });
      popTimer = setTimeout(popCard, INTRO);
    } else popCard();
  }

  const markers = list
    .map((e, i) => {
      const s = stopOf[i];
      if (!s) return '';
      const [x, y] = s.at;
      const status = statusOf(e);
      return `<button class="cnav-pin cnav-pin--${status}${s.label === 'right' ? ' cnav-pin--right' : ''}" type="button" tabindex="-1" data-i="${i}" style="--i:${i};left:${num((x / W) * 100)}%;top:${num((y / H) * 100)}%" aria-label="${esc(`${e.role}, ${e.org}`)}">
        <span class="cnav-pin-label"><b>${esc(e.role)}</b><small>${esc(e.period)} · ${esc(typeLabel(e))}</small></span>
        ${shield(i + 1, fill)}
        ${status === 'open' ? '<span class="cnav-pin-tag">Open</span>' : ''}
      </button>`;
    })
    .join('');

  const grid = [];
  for (let x = 80; x < W; x += 80) grid.push(`M${x} 0V${H}`);
  for (let y = 80; y < H; y += 80) grid.push(`M0 ${y}H${W}`);

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: hints(list[st.index ?? 0]),
    mount(stage) {
      stage.innerHTML = `
        <div class="cnav${reduced.matches ? '' : ' is-intro'}" data-card="left">
          <svg class="cnav-defs" aria-hidden="true"><defs><linearGradient id="${fill}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#f0473f"/><stop offset=".29" stop-color="#c8121d"/><stop offset=".29" stop-color="#fff"/><stop offset=".335" stop-color="#fff"/>
            <stop offset=".335" stop-color="#2f5fd6"/><stop offset="1" stop-color="#132b7a"/>
          </linearGradient></defs></svg>
          <section class="cnav-map" data-anim="left" aria-label="Career map">
            <div class="cnav-viewport">
              <div class="cnav-layer">
                <img class="cnav-img" src="${esc(map.image)}" alt="" draggable="false" decoding="async">
                <svg class="cnav-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="cnav-grid" d="${grid.join('')}"/></svg>
                ${markers}
              </div>
              <div class="cnav-sweep" aria-hidden="true"></div>
              <div class="cnav-hint" aria-hidden="true">${coarse.matches ? 'Tap a marker · Drag to move · Pinch to zoom' : 'Select a marker · Drag to move · Scroll to zoom'}</div>
              <div class="cnav-tools">
                <div class="cnav-compass" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 1.5l4.2 10.5L12 9.8 7.8 12z" fill="#fff"/><path d="M12 22.5 7.8 12l4.2 2.2 4.2-2.2z" fill="rgba(200,225,255,.4)"/></svg><span>N</span></div>
                <div class="cnav-zoom">
                  <button class="cnav-zoom-btn" type="button" tabindex="-1" data-zoom="in" aria-label="Zoom in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
                  <button class="cnav-zoom-btn" type="button" tabindex="-1" data-zoom="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
                </div>
              </div>
            </div>
            <svg class="cnav-leader is-hidden" aria-hidden="true"><polyline/><circle r="5"/><rect width="1" height="1"/></svg>
            <article class="cnav-card"></article>
            <div class="cnav-logo" aria-hidden="true">Career Nav</div>
          </section>
          <section class="cnav-list panel" data-anim>
            <header class="cnav-region"><span>${esc(map.region)}</span><b>${pad2(list.length)}</b></header>
            <div class="cnav-rows" data-scroll role="listbox" aria-label="${esc(map.region)}">
              ${list
                .map(
                  (e) =>
                    `<button class="cnav-row" type="button" role="option" data-status="${statusOf(e)}">${ROW_ICON[statusOf(e)]}<span class="cnav-row-main"><span class="cnav-row-title">${esc(e.role)}</span><small><span class="cnav-row-org">${esc(e.org)}</span><span>${esc(e.period)}</span></small></span></button>`,
                )
                .join('')}
            </div>
            <footer class="cnav-medal" aria-hidden="true"><div class="cnav-medal-track"></div></footer>
          </section>
        </div>`;
      root = stage.querySelector('.cnav');
      viewport = root.querySelector('.cnav-viewport');
      layer = root.querySelector('.cnav-layer');
      card = root.querySelector('.cnav-card');
      leader = root.querySelector('.cnav-leader');
      zoomIn = root.querySelector('[data-zoom="in"]');
      zoomOut = root.querySelector('[data-zoom="out"]');
      pins = list.map((e, i) => root.querySelector(`.cnav-pin[data-i="${i}"]`));

      layout();

      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-act]')) act(nav.index);
      });
      root.querySelector('.cnav-zoom').addEventListener('click', (e) => {
        const b = e.target.closest('[data-zoom]');
        if (!b) return;
        ctx.sfx.move();
        // Zoom around the selected marker while its card is open, so both stay in view.
        const [sx, sy] = open && pinAt ? [clamp(pinAt[0], 0, cw), clamp(pinAt[1], 0, ch)] : [cw / 2, ch / 2];
        zoomAt(b.dataset.zoom === 'in' ? 1.4 : 1 / 1.4, sx, sy);
      });

      // Drag to move, wheel or pinch to zoom.
      const touches = new Map();
      let drag = null;
      let pinch = null;
      let dragged = false;
      pins.forEach((pin, i) => {
        if (!pin) return;
        pin.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'mouse' || drag || (e.clientX === fx && e.clientY === fy)) return;
          track(e);
          nav.focus(i, { source: 'pointer' });
          reveal(i);
        });
        pin.addEventListener('click', () => {
          if (!hasCard(list[i]) || (nav.index === i && open)) act(i);
          else nav.focus(i, { source: 'pointer' });
          reveal(i);
        });
      });
      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.cnav-zoom')) return;
        dragged = false;
        touches.set(e.pointerId, local(e.clientX, e.clientY));
        if (touches.size === 1) drag = { id: e.pointerId, at: touches.get(e.pointerId), tx, ty, moving: false };
        else if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
          drag = null;
        }
      });
      viewport.addEventListener('pointermove', (e) => {
        if (!touches.has(e.pointerId)) return;
        const p = local(e.clientX, e.clientY);
        touches.set(e.pointerId, p);
        if (pinch && touches.size >= 2) {
          const [a, b] = [...touches.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          tx += m[0] - pinch.m[0];
          ty += m[1] - pinch.m[1];
          zoomAt(d / pinch.d, m[0], m[1], 'instant');
          pinch = { d, m };
          dragged = true;
          return;
        }
        if (!drag || drag.id !== e.pointerId) return;
        const dx = p[0] - drag.at[0];
        const dy = p[1] - drag.at[1];
        if (!drag.moving) {
          if (Math.hypot(dx, dy) < 6) return;
          drag.moving = true;
          viewport.setPointerCapture(e.pointerId);
          viewport.classList.add('is-dragging');
        }
        tx = drag.tx + dx;
        ty = drag.ty + dy;
        apply('instant');
        if (open) placeCard({ animate: false });
      });
      const release = (e) => {
        if (!touches.delete(e.pointerId)) return;
        if (drag?.moving) dragged = true;
        if (touches.size < 2) pinch = null;
        if (!touches.size) {
          drag = null;
          viewport.classList.remove('is-dragging');
        }
      };
      viewport.addEventListener('pointerup', release);
      viewport.addEventListener('pointercancel', release);
      // A drag that ends over a marker must not also click it.
      viewport.addEventListener(
        'click',
        (e) => {
          if (!dragged) return;
          dragged = false;
          e.stopPropagation();
          e.preventDefault();
        },
        true,
      );
      // A tap or click on the open map closes the card.
      viewport.addEventListener('click', (e) => {
        if (!e.target.closest('.cnav-pin, .cnav-zoom') && !docked()) setOpen(false);
      });
      viewport.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const [sx, sy] = local(e.clientX, e.clientY);
          const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
          zoomAt(Math.exp(-clamp(delta, -120, 120) * 0.0025), sx, sy, 'quick');
        },
        { passive: false },
      );

      const fromRoute = ctx.param ? list.findIndex((e) => e.id === ctx.param) : -1;
      // The list runs newest first, so the latest finished event is the first one.
      const latest = Math.max(0, list.findIndex((e) => statusOf(e) === 'done'));
      const start = fromRoute >= 0 ? fromRoute : st.index ?? latest;
      let first = true;
      const rows = [...root.querySelectorAll('.cnav-row')];
      // The page opens on the map alone; the card waits for a hover, key press or tap.
      nav = createNav(rows, {
        start,
        touchFocusFirst: true,
        onFocus: (el, i) => {
          focusEvent(i, { intro: first, show: !first });
          first = false;
        },
        onSelect: (el, i) => act(i),
      });
      // Coming back to the row that is already selected brings its card back.
      rows.forEach((row, i) => {
        row.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && reveal(i));
        row.addEventListener('click', () => reveal(i));
      });

      if (!reduced.matches) setTimeout(() => root?.classList.remove('is-intro'), 1400);

      // Hide the card shortly after the pointer leaves the markers, the list rows and the card.
      hover = (e) => {
        track(e);
        if (e.pointerType !== 'mouse' || !open || drag || docked()) return;
        clearTimeout(hideTimer);
        if (e.target.closest?.('.cnav-row, .cnav-pin') || overCard(e.clientX, e.clientY)) return;
        hideTimer = setTimeout(() => setOpen(false), 60);
      };
      leave = () => !docked() && setOpen(false);
      window.addEventListener('pointermove', hover, { capture: true, passive: true });
      document.documentElement.addEventListener('mouseleave', leave);
      ro = new ResizeObserver(layout);
      ro.observe(viewport);
    },
    handle(action) {
      if (action === 'select' && !list[nav.index]?.action) return true;
      return scrollPanel(card.querySelector('.cnav-card-body'), action) || nav.handle(action);
    },
    unmount() {
      window.removeEventListener('pointermove', hover, true);
      document.documentElement.removeEventListener('mouseleave', leave);
      clearTimeout(hideTimer);
      clearTimeout(coverTimer);
      clearTimeout(popTimer);
      ro?.disconnect();
    },
  };
}
