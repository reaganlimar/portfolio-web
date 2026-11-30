import { owner } from '../content/portfolio.js';
import { esc } from '../screens/util.js';

export function logoMarkup() {
  return `<img class="logo" src="${esc(owner.logo)}" alt="${esc(`${owner.short} ${owner.tagline}`)}" width="1616" height="445" decoding="async" draggable="false">`;
}
