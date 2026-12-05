export const STRENGTH = 0.06;
const SVG = 'http://www.w3.org/2000/svg';

export function initLens(screen) {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <filter id="lens" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
      <feImage result="map" preserveAspectRatio="none"></feImage>
      <feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap>
      <feGaussianBlur stdDeviation="0.35" edgeMode="duplicate"></feGaussianBlur>
    </filter>`;
  document.body.append(svg);
  const image = svg.querySelector('feImage');
  const displace = svg.querySelector('feDisplacementMap');
  const map = document.createElement('canvas');

  const build = () => {
    const W = screen.clientWidth;
    const H = screen.clientHeight;
    if (!W || !H) return;
    const mw = 320;
    const mh = Math.max(64, Math.round((mw * H) / W));
    map.width = mw;
    map.height = mh;
    const g = map.getContext('2d');
    const img = g.createImageData(mw, mh);
    const scale = Math.max(W, H) * STRENGTH * 0.42;
    for (let y = 0; y < mh; y++) {
      const py = ((y + 0.5) / mh) * 2 - 1;
      for (let x = 0; x < mw; x++) {
        const px = ((x + 0.5) / mw) * 2 - 1;
        const f = -STRENGTH * (1 - px * px) * (1 - py * py);
        const i = (y * mw + x) * 4;
        img.data[i] = Math.round(128 + ((((W / 2) * px * f) / scale) * 255));
        img.data[i + 1] = Math.round(128 + ((((H / 2) * py * f) / scale) * 255));
        img.data[i + 2] = 128;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    image.setAttribute('href', map.toDataURL());
    image.setAttribute('x', '0');
    image.setAttribute('y', '0');
    image.setAttribute('width', String(W));
    image.setAttribute('height', String(H));
    displace.setAttribute('scale', String(scale));
    screen.classList.add('has-lens');
  };

  new ResizeObserver(build).observe(screen);
  build();
}
