import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const base = import.meta.env.BASE_URL || '/';
export const assetUrl = (path) => base + String(path).replace(/^\/+/, '');

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadManifest(path) {
  const res = await fetch(assetUrl(path), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`manifest ${res.status}`);
  return res.json();
}

// Streams a file so progress is exact. `expected` is the uncompressed size from the manifest,
// which stays right even when the host gzips the response.
async function fetchBytes(url, expected, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onBytes(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onBytes(Math.min(got, expected || got));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out.buffer;
}

export async function loadModel(entry, onBytes = () => {}) {
  const buf = await fetchBytes(assetUrl(entry.url), entry.bytes, onBytes);
  return gltf.parseAsync(buf, '');
}

// Tracks several downloads as one 0..1 figure.
export function progressGroup(entries, onProgress) {
  const total = entries.reduce((a, e) => a + (e.bytes || 1), 0);
  const got = new Map();
  return (entry) => (bytes) => {
    got.set(entry, bytes);
    let sum = 0;
    got.forEach((v) => (sum += v));
    onProgress(Math.min(1, sum / total));
  };
}

export function disposeObject(root) {
  const textures = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && v.isTexture) textures.add(v);
      m.dispose();
    }
  });
  textures.forEach((t) => t.dispose());
}
