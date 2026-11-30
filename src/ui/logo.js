import { owner } from '../content/portfolio.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function logoSVG(id, { top = owner.short, bottom = owner.tagline } = {}) {
  const T = esc(top.toUpperCase());
  const B = esc(bottom.toUpperCase());
  const word = `x="16" y="116" font-size="120" textLength="524" lengthAdjust="spacingAndGlyphs"`;
  const sub = `x="548" y="176" font-size="52" text-anchor="end" textLength="318" lengthAdjust="spacingAndGlyphs"`;
  return `<svg class="logo" viewBox="0 0 560 196" role="img" aria-label="${esc(top)} ${esc(bottom)}">
  <defs>
    <linearGradient id="${id}-red" x1="0" y1="20" x2="0" y2="118" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffb08a"/>
      <stop offset=".22" stop-color="#ff4a26"/>
      <stop offset=".5" stop-color="#c8170d"/>
      <stop offset=".53" stop-color="#ef2d18"/>
      <stop offset=".8" stop-color="#9c0c06"/>
      <stop offset="1" stop-color="#5e0603"/>
    </linearGradient>
    <linearGradient id="${id}-steel" x1="0" y1="14" x2="0" y2="124" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset=".45" stop-color="#a9b3c2"/>
      <stop offset=".55" stop-color="#5d6676"/>
      <stop offset="1" stop-color="#dfe6ef"/>
    </linearGradient>
    <linearGradient id="${id}-shine" x1="0" y1="24" x2="0" y2="72" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity=".75"/>
      <stop offset=".6" stop-color="#fff" stop-opacity=".12"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${id}-ink" x1="0" y1="134" x2="0" y2="180" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#3a3f4a"/>
      <stop offset=".5" stop-color="#121419"/>
      <stop offset="1" stop-color="#030304"/>
    </linearGradient>
    <filter id="${id}-noise" x="0" y="0" width="560" height="196" filterUnits="userSpaceOnUse">
      <feTurbulence type="fractalNoise" baseFrequency="0.9 0.35" numOctaves="2" seed="7"/>
      <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -18 0 0 0 13.4"/>
    </filter>
    <filter id="${id}-rough" x="-5%" y="-10%" width="110%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="3" result="t"/>
      <feDisplacementMap in="SourceGraphic" in2="t" scale="1.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <mask id="${id}-wear" maskUnits="userSpaceOnUse" x="0" y="0" width="560" height="196">
      <rect width="560" height="196" fill="#fff" filter="url(#${id}-noise)"/>
    </mask>
  </defs>
  <g class="logo-word" filter="url(#${id}-rough)">
    <text ${word} fill="#000" opacity=".55" stroke="#000" stroke-width="20" stroke-linejoin="round" transform="translate(6 7)">${T}</text>
    <text ${word} fill="#07080d" stroke="#07080d" stroke-width="20" stroke-linejoin="round">${T}</text>
    <g mask="url(#${id}-wear)">
      <text ${word} fill="none" stroke="url(#${id}-steel)" stroke-width="10" stroke-linejoin="round">${T}</text>
      <text ${word} fill="url(#${id}-red)" stroke="#3a0402" stroke-width="2.5">${T}</text>
      <text ${word} fill="url(#${id}-shine)">${T}</text>
    </g>
  </g>
  <g class="logo-sub" filter="url(#${id}-rough)">
    <text ${sub} fill="#000" stroke="#000" stroke-width="12" stroke-linejoin="round" opacity=".6" transform="translate(4 5)">${B}</text>
    <text ${sub} fill="#07080d" stroke="#07080d" stroke-width="13" stroke-linejoin="round">${B}</text>
    <text ${sub} fill="none" stroke="#f3f6fb" stroke-width="6" stroke-linejoin="round">${B}</text>
    <text ${sub} fill="url(#${id}-ink)" mask="url(#${id}-wear)">${B}</text>
  </g>
</svg>`;
}
