// Picks a rendering tier for the device and steps it down if frames run long.

export const TIERS = [
  { name: 'low', height: 460, bloom: false, shadows: false, dust: 90, aa: false, aniso: 2, cube: 64 },
  { name: 'mid', height: 640, bloom: true, shadows: false, dust: 220, aa: false, aniso: 4, cube: 128 },
  { name: 'high', height: 900, bloom: true, shadows: true, dust: 380, aa: true, aniso: 8, cube: 128 },
];

function probe() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}

// Returns a tier index, or -1 when the 3D backdrop should not run at all.
// `override` comes from ?stage= (off | low | mid | high | force).
export function pickTier(override) {
  if (override === 'off') return -1;
  const forced = TIERS.findIndex((t) => t.name === override);
  if (forced >= 0) return forced;
  const gpu = probe();
  if (gpu === null) return override === 'force' ? 0 : -1;
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu) && override !== 'force') return -1;
  if (navigator.connection?.saveData && override !== 'force') return -1;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 2 || mem <= 2) return 0;
  if (coarse || mem <= 4 || cores <= 4) return 1;
  return 2;
}

// Watches frame time; calls onDrop() when the device can't keep up (at most once every few seconds).
export function createGovernor(onDrop) {
  let acc = 0;
  let frames = 0;
  let cooldown = 3;
  return {
    sample(dt, budget) {
      if (cooldown > 0) {
        cooldown -= dt;
        return;
      }
      acc += dt;
      frames++;
      if (acc < 2) return;
      const avg = acc / frames;
      acc = 0;
      frames = 0;
      if (avg > budget * 1.35) {
        onDrop();
        cooldown = 3;
      }
    },
  };
}
