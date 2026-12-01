const GITHUB =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z';

export const logos = {
  github: {
    box: '0 0 16 16',
    side: '#4a5870',
    shape: `<path d="${GITHUB}"/>`,
    face: `<defs><linearGradient id="lg-gh" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#dfe7f3"/><stop offset="1" stop-color="#9fb0c8"/></linearGradient></defs><path d="${GITHUB}" fill="url(#lg-gh)"/>`,
  },
  linkedin: {
    box: '0 0 24 24',
    side: '#063f78',
    shape: '<rect x="1" y="1" width="22" height="22" rx="3.6"/>',
    face: '<defs><linearGradient id="lg-li" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#2a8bea"/><stop offset="1" stop-color="#0a5bb0"/></linearGradient></defs><rect x="1" y="1" width="22" height="22" rx="3.6" fill="url(#lg-li)"/><g fill="#fff"><circle cx="7" cy="6.9" r="1.65"/><rect x="5.6" y="9.6" width="2.8" height="8.6" rx="0.3"/><path d="M10.6 9.6h2.7v1.3c.5-.9 1.6-1.5 2.9-1.5 2.4 0 3.3 1.5 3.3 3.9v4.9h-2.8v-4.3c0-1.1-.3-1.9-1.4-1.9-1.2 0-1.8.8-1.8 2v4.2h-2.9z"/></g>',
  },
  instagram: {
    box: '0 0 24 24',
    side: '#7a1d5c',
    shape: '<rect x="1" y="1" width="22" height="22" rx="6.2"/>',
    face: '<defs><linearGradient id="lg-ig" x1="0.1" y1="1" x2="0.9" y2="0"><stop offset="0" stop-color="#feda75"/><stop offset="0.25" stop-color="#fa7e1e"/><stop offset="0.5" stop-color="#d62976"/><stop offset="0.75" stop-color="#962fbf"/><stop offset="1" stop-color="#4f5bd5"/></linearGradient></defs><rect x="1" y="1" width="22" height="22" rx="6.2" fill="url(#lg-ig)"/><g fill="none" stroke="#fff" stroke-width="1.9"><rect x="5.6" y="5.6" width="12.8" height="12.8" rx="3.8"/><circle cx="12" cy="12" r="3.1"/></g><circle cx="16.1" cy="7.9" r="1" fill="#fff"/>',
  },
  mail: {
    box: '0 0 24 24',
    side: '#9a4a0c',
    shape: '<rect x="1" y="4.2" width="22" height="15.6" rx="2"/>',
    face: '<defs><linearGradient id="lg-ml" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#ff8a1f"/></linearGradient></defs><rect x="1" y="4.2" width="22" height="15.6" rx="2" fill="url(#lg-ml)"/><path d="M2.6 6.2l9.4 6.6 9.4-6.6" fill="none" stroke="#3a1a04" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.6 18l6.6-5.4M21.4 18l-6.6-5.4" fill="none" stroke="#3a1a04" stroke-opacity="0.35" stroke-width="1.1" stroke-linecap="round"/>',
  },
};

const shade = (hex, f) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('')}`;

export function logo3d(name, depth = 12) {
  const l = logos[name] || logos.mail;
  const layer = (i) =>
    `<svg class="logo3d-layer" style="--z:${i}" viewBox="${l.box}" aria-hidden="true"><g fill="${shade(l.side, 1 - (i / depth) * 0.55)}">${l.shape}</g></svg>`;
  return `<div class="logo3d"><div class="logo3d-spin">${Array.from({ length: depth }, (_, i) => layer(depth - i)).join('')}<svg class="logo3d-face" viewBox="${l.box}" aria-hidden="true">${l.face}</svg></div></div>`;
}
