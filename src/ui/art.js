const cache = new Map();
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

function rng(str) {
  let seed = 2166136261;
  for (const ch of str) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

function grain(g, w, h, r, amt = 18) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function vignette(g, w, h, a = 0.55) {
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(0,0,0,${a})`);
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}

const painters = {
  ui(g, w, h, hue, r, title) {
    g.fillStyle = hsl(hue, 30, 9);
    g.fillRect(0, 0, w, h);
    g.fillStyle = hsl(hue, 35, 14);
    g.fillRect(0, 0, w, h * 0.12);
    g.fillRect(0, 0, w * 0.2, h);
    g.fillStyle = hsl(hue, 80, 60);
    roundRect(g, w * 0.03, h * 0.035, h * 0.05, h * 0.05, 4);
    g.font = `700 ${h * 0.045}px "Barlow Condensed", sans-serif`;
    g.fillStyle = hsl(hue, 20, 92);
    g.fillText(title, w * 0.03 + h * 0.07, h * 0.075);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = i === 1 ? hsl(hue, 70, 55, 0.9) : hsl(hue, 20, 70, 0.25);
      roundRect(g, w * 0.025, h * (0.18 + i * 0.09), w * (0.1 + r() * 0.05), h * 0.035, 3);
    }
    const cols = 3;
    for (let i = 0; i < 6; i++) {
      const cx = w * 0.23 + (i % cols) * w * 0.255;
      const cy = h * 0.17 + Math.floor(i / cols) * h * 0.4;
      g.fillStyle = hsl(hue, 28, 15);
      roundRect(g, cx, cy, w * 0.235, h * 0.36, 8);
      g.fillStyle = hsl((hue + i * 25) % 360, 70, 55, 0.85);
      roundRect(g, cx + 10, cy + 10, w * 0.235 - 20, h * 0.14, 6);
      g.fillStyle = hsl(hue, 20, 80, 0.5);
      roundRect(g, cx + 10, cy + h * 0.19, w * 0.15, h * 0.03, 3);
      g.fillStyle = hsl(hue, 20, 80, 0.25);
      roundRect(g, cx + 10, cy + h * 0.25, w * 0.19, h * 0.025, 3);
      roundRect(g, cx + 10, cy + h * 0.3, w * 0.12, h * 0.025, 3);
    }
    g.strokeStyle = hsl(hue, 90, 65);
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= 10; x++) {
      const px = w * 0.24 + x * w * 0.069;
      const py = h * 0.93 - r() * h * 0.07 - x * h * 0.004;
      x ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();
  },

  game(g, w, h, hue, r) {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, hsl(hue, 70, 30));
    bg.addColorStop(1, hsl((hue + 60) % 360, 80, 12));
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w * 0.5, h * 0.56);
    g.transform(1, -0.18, 0.55, 0.55, 0, 0);
    const k = w * 0.052;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(g, -k * 7.6, -k * 2.4, k * 15.6, k * 5.4, 14);
    g.fillStyle = hsl(hue, 15, 18);
    roundRect(g, -k * 7.8, -k * 2.8, k * 15.6, k * 5.4, 14);
    for (let row = 0; row < 4; row++) {
      for (let c = 0; c < 13; c++) {
        const x = -k * 7.3 + c * k * 1.13;
        const y = -k * 2.3 + row * k * 1.18;
        const accent = r() < 0.18;
        g.fillStyle = accent ? hsl((hue + 180) % 360, 80, 55) : hsl(hue, 10, 86);
        roundRect(g, x, y + k * 0.12, k, k, 6);
        g.fillStyle = accent ? hsl((hue + 180) % 360, 85, 68) : '#fff';
        roundRect(g, x + k * 0.12, y, k * 0.76, k * 0.76, 5);
      }
    }
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 12; i++) g.fillRect(r() * w, 0, 2, h);
  },

  ascii(g, w, h, hue, r) {
    g.fillStyle = '#050307';
    g.fillRect(0, 0, w, h);
    const chars = '*#@%&+=~^:;oO0';
    const size = Math.round(h * 0.028);
    g.font = `700 ${size}px "Courier New", monospace`;
    const cx = w * 0.5;
    const cy = h * 0.42;
    for (let y = 0; y < h; y += size) {
      for (let x = 0; x < w; x += size * 0.62) {
        const dx = (x - cx) / (h * 0.32);
        const dy = (y - cy) / (h * 0.32);
        const a = Math.atan2(dy, dx);
        const d = Math.hypot(dx, dy);
        const petal = Math.abs(Math.cos(a * 3)) * 0.9 + 0.1;
        let color = null;
        if (d < 0.12) color = hsl(48, 100, 60);
        else if (d < petal) color = hsl(hue + (r() - 0.5) * 30, 85, 55 + (1 - d) * 25);
        else if (Math.abs(x - cx) < size * 0.7 && y > cy) color = hsl(120, 60, 40);
        if (color && r() < 0.92) {
          g.fillStyle = color;
          g.fillText(chars[Math.floor(r() * chars.length)], x, y);
        }
      }
    }
    g.fillStyle = hsl(hue, 80, 85);
    g.font = `italic 700 ${h * 0.09}px Georgia, serif`;
    g.textAlign = 'center';
    g.fillText('Happy Birthday!', cx, h * 0.92);
    g.textAlign = 'start';
  },

  poster(g, w, h, hue, r, title) {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, hsl(hue, 85, 45));
    bg.addColorStop(1, hsl((hue + 330) % 360, 80, 14));
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w * 0.7, h * 0.4);
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2;
      const d0 = 20 + r() * w * 0.2;
      const d1 = d0 + w * (0.2 + r() * 0.6);
      g.strokeStyle = i % 5 ? `rgba(255,255,255,${0.05 + r() * 0.15})` : hsl((hue + 40) % 360, 100, 65, 0.6);
      g.lineWidth = 1 + r() * 3;
      g.beginPath();
      g.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      g.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      g.stroke();
    }
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, h * 0.34, w, h * 0.34);
    g.save();
    g.transform(1, 0, -0.18, 1, 0, 0);
    g.font = `900 italic ${h * 0.16}px "Exo 2", sans-serif`;
    g.fillStyle = '#fff';
    const words = title.toUpperCase().split(' ');
    const line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
    const line2 = words.slice(Math.ceil(words.length / 2)).join(' ');
    g.fillText(line1, w * 0.12, h * 0.5, w * 0.85);
    g.fillStyle = hsl((hue + 40) % 360, 100, 62);
    if (line2) g.fillText(line2, w * 0.16, h * 0.65, w * 0.82);
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.font = `600 ${h * 0.035}px "Barlow Condensed", sans-serif`;
    g.fillText('NO. ' + String(Math.floor(r() * 90) + 10), w * 0.05, h * 0.08);
  },

  photo(g, w, h, hue, r) {
    const night = hue > 170 && hue < 260;
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, night ? hsl(hue, 60, 8) : hsl(hue + 190, 40, 32));
    sky.addColorStop(0.6, night ? hsl(hue, 55, 20) : hsl(hue + 10, 80, 55));
    sky.addColorStop(1, night ? hsl(hue - 20, 60, 40) : hsl(hue + 20, 95, 72));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const sx = w * (0.25 + r() * 0.5);
    const sun = g.createRadialGradient(sx, h * 0.55, 0, sx, h * 0.55, h * 0.5);
    sun.addColorStop(0, night ? 'rgba(200,230,255,0.5)' : 'rgba(255,245,210,0.95)');
    sun.addColorStop(1, 'rgba(255,200,150,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = hsl(hue + 200, 25, (night ? 6 : 18) - layer * 4, 0.9);
      let x = 0;
      while (x < w) {
        const bw = 20 + r() * 60;
        const bh = h * (0.12 + r() * 0.3) * (1 - layer * 0.2);
        g.fillRect(x, h * (0.62 + layer * 0.04) - bh, bw, bh + h);
        if (night)
          for (let i = 0; i < 6; i++) {
            g.fillStyle = `rgba(255,220,140,${0.4 * r()})`;
            g.fillRect(x + r() * bw, h * (0.62 + layer * 0.04) - r() * bh, 2, 2);
            g.fillStyle = hsl(hue + 200, 25, (night ? 6 : 18) - layer * 4, 0.9);
          }
        x += bw + 2;
      }
    }
    g.fillStyle = night ? '#07080c' : hsl(hue + 200, 20, 10);
    g.fillRect(0, h * 0.72, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = h * (0.78 + r() * 0.18);
      const warm = r() < 0.5;
      g.strokeStyle = warm ? `rgba(255,${80 + r() * 80},40,${0.4 + r() * 0.5})` : `rgba(255,250,230,${0.3 + r() * 0.5})`;
      g.lineWidth = 1 + r() * 2.5;
      g.beginPath();
      g.moveTo(-10, y);
      g.bezierCurveTo(w * 0.3, y - h * 0.02, w * 0.7, y + h * 0.01, w + 10, y - h * 0.03);
      g.stroke();
    }
    vignette(g, w, h, 0.6);
    grain(g, w, h, r, 22);
  },

  brand(g, w, h, hue, r, title) {
    g.fillStyle = hsl(hue, 45, 12);
    g.fillRect(0, 0, w, h);
    g.strokeStyle = hsl(hue, 50, 30, 0.5);
    g.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    const initials = title
      .replace(/[^A-Za-z ]/g, '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
    const cx = w / 2;
    const cy = h * 0.36;
    const R = h * 0.2;
    g.fillStyle = hsl(hue, 85, 52);
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i * Math.PI) / 3;
      g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.stroke();
    g.save();
    g.transform(1, 0, -0.15, 1, cy * 0.15, 0);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `900 italic ${R * 0.9}px "Exo 2", sans-serif`;
    g.fillText(initials || 'R', cx, cy + R * 0.32);
    g.restore();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `700 ${h * 0.065}px "Barlow Condensed", sans-serif`;
    g.fillText(title.toUpperCase(), cx, h * 0.69, w * 0.9);
    g.textAlign = 'start';
    const sw = w * 0.08;
    [hue, hue + 30, hue + 180, 0].forEach((hh, i) => {
      g.fillStyle = i === 3 ? '#f2f2f2' : hsl(hh % 360, 80, 55);
      g.fillRect(cx - sw * 2 + i * sw, h * 0.74, sw - 4, h * 0.035);
    });
  },
};

export function coverArt({ hue = 210, style = 'poster' } = {}, title = '', w = 640, h = 400) {
  const key = `${style}|${hue}|${title}|${w}x${h}`;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: style === 'photo' });
  (painters[style] || painters.poster)(g, w, h, hue, rng(key), title);
  const url = c.toDataURL('image/jpeg', 0.86);
  cache.set(key, url);
  return url;
}

export function imagesFor(entry, w, h) {
  if (entry.images?.length) return entry.images;
  if (entry.image) return [entry.image];
  return [coverArt(entry.art, entry.title, w, h)];
}
