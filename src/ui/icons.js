const svg = (body, vb = '0 0 24 24') => `<svg class="ico" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const stroke = (d, w = 2) => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);

export const icons = {
  external: stroke('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'),
  bulb: stroke('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z'),
  check: stroke('M4 12.5l5 5L20 7', 2.6),
  chevL: stroke('M15 5l-7 7 7 7', 2.6),
  chevR: stroke('M9 5l7 7-7 7', 2.6),
  copy: stroke('M8 8h12v12H8zM16 8V4H4v12h4'),
  sound: stroke('M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'),
  mute: stroke('M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6'),
  expand: stroke('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  car: stroke('M3 15.5V13l2.2-4.6C5.6 7.6 6.3 7 7.2 7h9.6c.9 0 1.6.6 2 1.4L21 13v2.5M3.5 12.6h17M9 16.5h6M7 18.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 18.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'),
};

export const pad = {
  cross: `<svg class="btn-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.4" fill="#0a1430" stroke="#9cc3ff" stroke-width="1.4"/><path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" stroke="#8ab8ff" stroke-width="2.3" stroke-linecap="round"/></svg>`,
  circle: `<svg class="btn-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.4" fill="#0a1430" stroke="#9cc3ff" stroke-width="1.4"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="#ff6a6a" stroke-width="2.2"/></svg>`,
  dpad: `<svg class="btn-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 1.5h6v7.5h7.5v6H15v7.5H9V15H1.5V9H9z" fill="#0a1430" stroke="#9cc3ff" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 3.6l1.6 2.2h-3.2zM12 20.4l1.6-2.2h-3.2zM3.6 12l2.2-1.6v3.2zM20.4 12l-2.2-1.6v3.2z" fill="#d6e6ff"/></svg>`,
  shoulder: (label) => `<span class="btn-shoulder" aria-hidden="true">${label}</span>`,
};

export const helmet = `<svg class="helmet" viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="hm-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6a3c"/><stop offset=".55" stop-color="#d0190d"/><stop offset="1" stop-color="#5a0703"/></linearGradient>
    <linearGradient id="hm-visor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fe8ff"/><stop offset=".4" stop-color="#1d5fbf"/><stop offset="1" stop-color="#061230"/></linearGradient>
    <radialGradient id="hm-bg" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#1d4a9a"/><stop offset="1" stop-color="#040a1c"/></radialGradient>
  </defs>
  <rect width="200" height="200" fill="url(#hm-bg)"/>
  <g opacity=".35" stroke="#5fb8ff" stroke-width=".6">${Array.from({ length: 10 }, (_, i) => `<path d="M0 ${i * 20 + 10}h200M${i * 20 + 10} 0v200"/>`).join('')}</g>
  <path d="M36 128c-6-52 22-92 70-92 44 0 66 32 64 72l-6 34c-2 10-10 16-20 16H70c-16 0-30-12-34-30z" fill="url(#hm-shell)" stroke="#120202" stroke-width="4"/>
  <path d="M60 64c18-18 58-22 82-2" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>
  <path d="M46 94c10-14 40-20 74-18 24 2 44 8 50 16l-4 30c-30 6-78 6-112-2z" fill="url(#hm-visor)" stroke="#0a0f1e" stroke-width="4"/>
  <path d="M64 92c16-6 40-8 62-6" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>
  <path d="M48 140h112" stroke="#ffd23f" stroke-width="6"/>
  <path d="M40 150c30 10 90 12 124 0" fill="none" stroke="#111" stroke-width="4"/>
</svg>`;
