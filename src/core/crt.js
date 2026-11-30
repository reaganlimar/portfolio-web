const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const rand = (a, b) => a + Math.random() * (b - a);

export function createCRT({ screen, crt, noise, dip }) {
  const nctx = noise.getContext('2d');
  noise.width = 200;
  noise.height = 150;
  const frames = Array.from({ length: 8 }, () => {
    const img = nctx.createImageData(noise.width, noise.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    return img;
  });

  let f = 0;
  let lastNoise = 0;
  const tick = (now) => {
    if (now - lastNoise > 45) {
      lastNoise = now;
      f = (f + 1 + Math.floor(Math.random() * 3)) % frames.length;
      nctx.putImageData(frames[f], 0, 0);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  function glitch(strength = 1) {
    if (reduced.matches) return;
    const s = strength;
    crt.animate(
      [
        { transform: 'none', filter: 'none' },
        { transform: `translateX(${-0.5 * s}%) skewX(${-0.8 * s}deg)`, filter: `brightness(${1 + 0.25 * s})` },
        { transform: `translateX(${0.35 * s}%) scaleY(${1 + 0.006 * s})` },
        { transform: `translateX(${-0.15 * s}%)` },
        { transform: 'none', filter: 'none' },
      ],
      { duration: 160 + 60 * s, easing: 'steps(5, end)' },
    );
  }

  function pulse() {
    if (reduced.matches) return;
    const depth = rand(0.04, 0.12);
    dip.animate([{ opacity: 0 }, { opacity: depth }, { opacity: depth * 0.3 }, { opacity: depth * 0.8 }, { opacity: 0 }], {
      duration: rand(140, 320),
      easing: 'steps(4, end)',
    });
  }

  const loop = (fn, min, max) => {
    const run = () => {
      if (!document.hidden) fn();
      setTimeout(run, rand(min, max));
    };
    setTimeout(run, rand(min, max));
  };
  loop(() => glitch(rand(0.3, 0.8)), 5000, 11000);
  loop(pulse, 2200, 6000);

  function powerOn() {
    screen.classList.add('is-on');
    if (reduced.matches) {
      return crt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'backwards' }).finished;
    }
    const a = crt.animate(
      [
        { transform: 'scale(0.002, 0.002)', filter: 'brightness(6) saturate(0)', offset: 0 },
        { transform: 'scale(1, 0.004)', filter: 'brightness(6) saturate(0)', offset: 0.28 },
        { transform: 'scale(1, 0.004)', filter: 'brightness(5) saturate(0.2)', offset: 0.38 },
        { transform: 'scale(1, 1.04)', filter: 'brightness(2.4) saturate(0.6)', offset: 0.62 },
        { transform: 'scale(1, 0.985)', filter: 'brightness(1.4)', offset: 0.78 },
        { transform: 'none', filter: 'none', offset: 1 },
      ],
      { duration: 1100, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' },
    );
    return a.finished;
  }

  return { glitch, pulse, powerOn };
}
