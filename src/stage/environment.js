// Track materials, sky, sun and fog. Each scene in config/sequence.js brings its own lighting
// (its "look"), applied when the sequence cuts to it.
import * as THREE from 'three';

// ---------- track ----------

// The tracks carry the game's own pre-baked lighting as vertex colours, stored PS2-style at half
// range (0x80 = full brightness, so they read 0..0.5 here). Those meshes are drawn unlit with the
// colours doubled back up (`prelight`: gain and gamma, see applyPrelight); this is what gives
// tunnels, underpasses and building shadows their original shading. Meshes without baked colours
// fall back to simple Lambert lighting from the scene's sun and sky.
//
// Some surfaces lost their textures in the rip (they all use the catch-all "Merged_materials"):
// - sign boards (the chevron group) are removed: they have no texture coordinates to re-skin;
// - everything else gets a plain plaster/concrete texture projected in world space, tinted per
//   map, so it reads as an ordinary wall instead of a blank white slab.

let plaster = null;
function plasterTexture() {
  if (plaster) return plaster;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  // Value noise at a few scales: soft blotches plus fine grain, with faint panel joints.
  const rnd = (x, y, seed) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x, y, cell, seed) => {
    const n = S / cell;
    const fx = x / cell;
    const fy = y / cell;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
    const sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
    const at = (a, b) => rnd(((a % n) + n) % n, ((b % n) + n) % n, seed);
    return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0.78 + (noise(x, y, 64, 1) - 0.5) * 0.12 + (noise(x, y, 16, 2) - 0.5) * 0.08 + (rnd(x, y, 3) - 0.5) * 0.06;
      if (y % 128 < 2 || x % 128 < 2) v -= 0.07;
      const k = Math.max(0, Math.min(255, Math.round(v * 255)));
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  plaster = new THREE.CanvasTexture(c);
  plaster.wrapS = plaster.wrapT = THREE.RepeatWrapping;
  plaster.colorSpace = THREE.SRGBColorSpace;
  return plaster;
}

// Texture by world position (no UVs needed): one tile per 4 m, blended across the three axes.
function worldTextured(mat, tex) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.triTex = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTriN = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D triTex;\nvarying vec3 vTriPos;\nvarying vec3 vTriN;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 tw = abs(vTriN) + 1e-4; tw = tw * tw * tw * tw; tw /= tw.x + tw.y + tw.z;
        vec3 tp = vTriPos * 0.25;
        vec3 tc = texture2D(triTex, tp.zy).rgb * tw.x + texture2D(triTex, tp.xz).rgb * tw.y + texture2D(triTex, tp.xy).rgb * tw.z;
        diffuseColor.rgb *= tc;`,
      );
  };
  mat.customProgramCacheKey = () => 'world-plaster';
}

// Baked vertex colours -> light level: floor + (1 - floor) * (gain * c) ^ gamma. The floor keeps
// shadows dim but readable (and coloured by their textures), as on the PS2. The raw values are
// kept so the curve can be changed later.
const rawColors = new WeakMap();
export function applyPrelight(geometries, gain, gamma, floor = 0) {
  const f = (v) => floor + (1 - floor) * Math.min(2, (gain * v) ** gamma);
  for (const geo of geometries) {
    const c = geo.attributes.color;
    let raw = rawColors.get(geo);
    if (!raw) {
      raw = new Float32Array(c.count * 3);
      for (let i = 0; i < c.count; i++) {
        raw[i * 3] = c.getX(i);
        raw[i * 3 + 1] = c.getY(i);
        raw[i * 3 + 2] = c.getZ(i);
      }
      rawColors.set(geo, raw);
      // Normalised integer storage can't hold values above 1: switch to floats.
      if (c.normalized || !(c.array instanceof Float32Array) || c.itemSize !== 3) {
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.count * 3), 3));
      }
    }
    const out = geo.attributes.color;
    for (let i = 0; i < out.count; i++) {
      out.setXYZ(i, f(raw[i * 3]), f(raw[i * 3 + 1]), f(raw[i * 3 + 2]));
    }
    out.needsUpdate = true;
  }
}

export function prepareTrack(root, tier) {
  const backdrop = [];
  const water = [];
  const signs = [];
  const baked = [];
  const plain = []; // untextured, re-skinned with plaster
  const prelit = new Set();
  const swapped = new Map();
  const disposed = new Set();
  const blankSigns = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
    const src = o.material;
    const group = src.userData.group || 'unit';
    if (group === 'chevron' && !src.map) {
      blankSigns.push(o);
      return;
    }
    const hasColors = !!o.geometry.attributes.color;
    const untextured = !src.map && group === 'unit';
    if (untextured && !o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    // A material can be shared by meshes with and without baked colours: keep one copy of each.
    const key = `${src.uuid}:${hasColors}`;
    let mat = swapped.get(key);
    if (!mat) {
      if (src.map) {
        src.map.anisotropy = tier.aniso;
        src.map.needsUpdate = true;
      }
      const common = { map: src.map, color: src.color, side: src.side, alphaTest: src.alphaTest, transparent: src.transparent, opacity: src.opacity, vertexColors: hasColors };
      if (group === 'backdrop') {
        // Distant skyline/hills: unlit and tinted towards the haze by hand, so it stays a silhouette past the fog.
        mat = new THREE.MeshBasicMaterial({ ...common, fog: false });
        backdrop.push(mat);
      } else if (group === 'shade') {
        // Baked shadow decals (see scripts/optimize-assets.mjs): soft dark patches laid on the road.
        mat = new THREE.MeshBasicMaterial({ map: src.map, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      } else if (hasColors) {
        mat = new THREE.MeshBasicMaterial({ ...common, color: 0xffffff });
        baked.push(mat);
        if (group === 'water') water.push(mat);
      } else {
        mat = new THREE.MeshLambertMaterial(common);
        if (group === 'water') water.push(mat);
        if (group === 'chevron') signs.push(mat);
      }
      if (untextured) {
        worldTextured(mat, plasterTexture());
        plain.push(mat);
      }
      mat.name = src.name;
      mat.userData.group = group;
      mat.userData.untextured = untextured;
      swapped.set(key, mat);
      disposed.add(src);
    }
    if (hasColors && group !== 'backdrop' && group !== 'shade') prelit.add(o.geometry);
    o.material = mat;
    o.receiveShadow = tier.shadows && group !== 'backdrop';
    if (group === 'backdrop') o.renderOrder = -1;
  });
  for (const o of blankSigns) {
    o.removeFromParent();
    o.geometry.dispose();
    disposed.add(o.material);
  }
  disposed.forEach((m) => m.dispose());
  return { backdrop, water, signs, baked, plain, prelit: [...prelit], prelight: null };
}

// ---------- sky ----------

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFrag = /* glsl */ `
uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sun; uniform vec3 haze;
uniform vec3 sunDir; uniform float time; uniform float night; uniform float clouds;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
// 3D value noise on the view direction: puffs keep their shape right down to the horizon, with no seam.
float noise3(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 o = i.xy + i.z * vec2(37.0, 17.0);
  float a = mix(mix(hash(o), hash(o + vec2(1, 0)), f.x), mix(hash(o + vec2(0, 1)), hash(o + vec2(1, 1)), f.x), f.y);
  o += vec2(37.0, 17.0);
  float b = mix(mix(hash(o), hash(o + vec2(1, 0)), f.x), mix(hash(o + vec2(0, 1)), hash(o + vec2(1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
float puff(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise3(p); p *= 2.1; a *= 0.52; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(low, mid, smoothstep(-0.02, 0.22, h));
  col = mix(col, top, smoothstep(0.22, 0.75, h));
  col = mix(col, haze * 0.55, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, sunDir), 0.0);
  col += sun * (pow(s, 900.0) * 2.4 * (1.0 - night * 0.6) + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.12);
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.16);
    vec3 p = d * vec3(5.0, 13.0, 5.0) + vec3(time * 0.025, 0.0, time * 0.01);
    float n = puff(p);
    float c = smoothstep(0.5, 0.66, n) * smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.5, 0.85, h)) * clouds;
    // Tops catch the light, undersides stay shaded.
    float lit = clamp((n - puff(p + vec3(0.0, 0.45, 0.0))) * 4.5 + 0.55, 0.0, 1.0);
    vec3 bright = mix(vec3(1.0), sun, 0.15 + pow(s, 3.0) * 0.5);
    vec3 cc = mix(mix(mid, top, 0.25), bright, lit) * mix(1.0, 0.35, night);
    col = mix(col, cc, min(c, 1.0) * 0.95);
    float star = step(0.9965, hash(floor(uv * 90.0))) * smoothstep(0.1, 0.4, h) * night * (1.0 - c);
    col += vec3(star) * 0.9;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createSky() {
  const uniforms = {
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    sun: { value: new THREE.Color() },
    haze: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
    time: { value: 0 },
    night: { value: 0 },
    clouds: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false }),
  );
  mesh.scale.setScalar(2000);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return { mesh, uniforms };
}

// ---------- world ----------

const DEG = Math.PI / 180;

export function createWorld(scene) {
  const sky = createSky();
  scene.add(sky.mesh);
  scene.fog = new THREE.Fog(0x9fb4c8, 120, 900);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(hemi, sun, sun.target);

  const sunDir = new THREE.Vector3(0, 0.5, 1).normalize();
  const fogColor = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  let parts = { backdrop: [], water: [], signs: [], baked: [], plain: [] };
  let backdropMix = 0.5;
  // Daylight values from the scene's look, and what they become under a roof (tunnels, decks).
  const base = { sky: new THREE.Color(), ground: new THREE.Color(), hemi: 1, sun: 1 };
  const under = { sky: new THREE.Color(), ground: new THREE.Color(), hemi: 1, sun: 0.15 };

  return {
    sky,
    sun,
    sunDir,
    // The prepared track now on screen (see prepareTrack).
    setTrack(p) {
      parts = p || { backdrop: [], water: [], signs: [], baked: [], plain: [] };
      for (const m of parts.backdrop) m.color.copy(white).lerp(fogColor, backdropMix);
    },
    // look: { sky: [top, mid, low], sun: [azimuth deg (0 = +z, 90 = +x), elevation deg], sunColor, sunIntensity,
    //         hemi: [skyColor, groundColor, intensity], fog: [color, near, far], clouds, backdrop }
    apply(look) {
      const [az, el] = look.sun;
      sunDir.set(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG));
      const u = sky.uniforms;
      u.top.value.set(look.sky[0]);
      u.mid.value.set(look.sky[1]);
      u.low.value.set(look.sky[2]);
      u.sun.value.set(look.sunColor);
      u.haze.value.set(look.fog[0]);
      u.sunDir.value.copy(sunDir);
      u.night.value = 0;
      u.clouds.value = look.clouds ?? 1;
      fogColor.set(look.fog[0]);
      scene.fog.color.copy(fogColor);
      scene.fog.near = look.fog[1];
      scene.fog.far = look.fog[2];
      hemi.color.set(look.hemi[0]);
      hemi.groundColor.set(look.hemi[1]);
      hemi.intensity = look.hemi[2];
      sun.color.set(look.sunColor);
      sun.intensity = look.sunIntensity;
      base.sky.copy(hemi.color);
      base.ground.copy(hemi.groundColor);
      base.hemi = hemi.intensity;
      base.sun = sun.intensity;
      const c = look.cover ?? {};
      under.sky.set(c.sky ?? '#c08a58');
      under.ground.set(c.ground ?? '#3a2c22');
      under.hemi = base.hemi * (c.hemi ?? 0.5);
      under.sun = base.sun * (c.sun ?? 0.12);
      backdropMix = look.backdrop ?? 0.45;
      for (const m of parts.backdrop) m.color.copy(white).lerp(fogColor, backdropMix);
      for (const m of parts.signs) m.emissiveIntensity = 0;
      // Baked track lighting: the curve (once per map) and this scene's overall level.
      const [gain, gamma, floor] = look.prelight ?? [2, 1.6, 0.06];
      if (parts.prelit && String(parts.prelight) !== String([gain, gamma, floor])) {
        applyPrelight(parts.prelit, gain, gamma, floor);
        parts.prelight = [gain, gamma, floor];
      }
      for (const m of parts.baked) m.color.setScalar(look.baked ?? 1);
      // Surfaces whose texture was lost: tinted plaster.
      for (const m of parts.plain ?? []) {
        m.color.set(look.plain ?? '#b8b2a6');
        if (m.vertexColors) m.color.multiplyScalar(look.baked ?? 1);
      }
    },
    // k: 0 = open sky, 1 = fully under a roof.
    setCover(k) {
      hemi.color.copy(base.sky).lerp(under.sky, k);
      hemi.groundColor.copy(base.ground).lerp(under.ground, k);
      hemi.intensity = base.hemi + (under.hemi - base.hemi) * k;
      sun.intensity = base.sun + (under.sun - base.sun) * k;
    },
    update(t, camera) {
      sky.mesh.position.copy(camera.position);
      sky.uniforms.time.value = t;
      sun.target.position.copy(camera.position);
      sun.position.copy(camera.position).addScaledVector(sunDir, 200);
      for (const m of parts.water) if (m.map) m.map.offset.set((t * 0.004) % 1, (t * 0.011) % 1);
    },
    dispose() {
      sky.mesh.geometry.dispose();
      sky.mesh.material.dispose();
    },
  };
}
