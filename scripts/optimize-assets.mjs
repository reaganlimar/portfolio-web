// Builds web-ready copies of the downloaded Burnout 3 map and car models.
// The originals are only read, never modified.
//
//   node scripts/optimize-assets.mjs --maps "<maps folder>" --cars "<cars folder>"
//
// Map: flattened, baked to metres, cropped to the area the camera can see,
// merged by material (thousands of meshes -> ~100 draw calls), meshopt-compressed,
// textures re-encoded as WebP.
// Cars: hierarchy kept (wheels must stay separate to spin), unused LOD wheels
// dropped, meshopt-compressed, textures re-encoded as WebP.
// Writes public/models/*.glb and public/models/manifest.json.

import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { clearNodeTransform, dedup, flatten, getBounds, join, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]] : acc), []),
);
const OUT = path.resolve('public/models');
const config = JSON.parse(await fs.readFile(path.resolve('scripts/assets.config.json'), 'utf8'));
const mapsDir = args.maps || process.env.MAPS_DIR;
const carsDir = args.cars || process.env.CARS_DIR;
if (!mapsDir || !carsDir) {
  console.error('Usage: node scripts/optimize-assets.mjs --maps <dir> --cars <dir>');
  process.exit(1);
}

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const titleCase = (s) => s.replace(/\(.*?\)|-?\s*burnout\s*3\s*-?/gi, '').trim().replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function stats(doc) {
  let tris = 0;
  let prims = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      prims++;
      const idx = p.getIndices();
      tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return { tris: Math.round(tris), drawCalls: prims };
}

function credit(doc, file) {
  const extras = doc.getRoot().getAsset().extras || {};
  return { title: extras.title || path.basename(file, '.glb'), author: extras.author || 'unknown', license: extras.license || 'unknown', source: extras.source || '' };
}

// A soft-edged black square: stands in for baked shadow decals whose alpha shape was lost in the rip.
async function softShadowPng() {
  const S = 64;
  const px = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const e = Math.min(x + 0.5, S - x - 0.5, y + 0.5, S - y - 0.5) / (S / 2);
      const t = Math.min(1, e / 0.6);
      px[(y * S + x) * 4 + 3] = Math.round(255 * 0.62 * t * t * (3 - 2 * t));
    }
  }
  return sharp(px, { raw: { width: S, height: S, channels: 4 } }).png().toBuffer();
}

// The rip dropped alpha modes. Restore cut-outs where the texture still has transparent pixels,
// and turn solid-black textures (baked shadow decals that lost their alpha) into soft shadows.
async function fixAlpha(doc) {
  let cutouts = 0;
  let shadows = 0;
  let shadowImage = null;
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getBaseColorTexture();
    if (!tex || mat.getAlphaMode() !== 'OPAQUE') continue;
    const img = sharp(Buffer.from(tex.getImage()));
    const { data } = await img.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let clear = 0;
    let lum = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 8) clear++;
      lum += data[i] + data[i + 1] + data[i + 2];
    }
    const n = data.length / 4;
    if (clear / n > 0.05) {
      mat.setAlphaMode('MASK').setAlphaCutoff(0.5);
      cutouts++;
    } else if (lum / (n * 3) < 6) {
      shadowImage ??= await softShadowPng();
      const decal = doc.createTexture(`${tex.getName() || 'shadow'}-soft`).setImage(shadowImage).setMimeType('image/png');
      mat.setBaseColorTexture(decal).setAlphaMode('BLEND').setExtras({ ...mat.getExtras(), group: 'shade' });
      shadows++;
    }
  }
  return { cutouts, shadows };
}

async function buildMap(entry) {
  const file = path.join(mapsDir, entry.file);
  const doc = await io.read(file);
  const before = stats(doc);
  const root = doc.getRoot();

  // Remember what each material is for (road/buildings vs distant backdrop vs water) before names are merged away.
  // Some materials are shared between groups (e.g. tunnel linings and the distant backdrop): those get a
  // copy per group, so track geometry is never mistaken for backdrop (unlit, no collision).
  const perGroup = new Map(); // material -> Map(group -> material)
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const group = (node.getName().match(/^(unit|backdrop|water|chevron|reflection)/) || [, 'unit'])[1];
    for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial();
      if (!m) continue;
      let copies = perGroup.get(m);
      if (!copies) {
        copies = new Map();
        perGroup.set(m, copies);
        m.setExtras({ ...m.getExtras(), group });
        copies.set(group, m);
      }
      if (!copies.has(group)) {
        const c = m.clone().setName(`${m.getName()}-${group}`).setExtras({ ...m.getExtras(), group });
        copies.set(group, c);
      }
      p.setMaterial(copies.get(group));
    }
  }

  await doc.transform(flatten());

  // Bake every node's world transform (incl. the 0.01 FBX scale) into the vertices, in metres.
  for (const node of root.listNodes()) {
    if (!node.getMesh()) continue;
    const m = node.getMatrix().slice();
    for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= entry.scale;
    node.setMatrix(m);
    clearNodeTransform(node);
  }

  // Crop to what the camera can ever see: the union of the map's areas ([x, z, radius] in metres).
  // The distant backdrop (skyline/hills) is always kept.
  const areas = entry.areas || [[...entry.center, entry.radius]];
  let dropped = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const group = mesh.listPrimitives()[0]?.getMaterial()?.getExtras().group;
    if (group === 'backdrop') continue;
    const { min, max } = getBounds(node);
    const inside = areas.some(([ax, az, r]) => Math.hypot(Math.max(min[0] - ax, 0, ax - max[0]), Math.max(min[2] - az, 0, az - max[2])) <= r);
    if (!inside) {
      node.dispose();
      dropped++;
    }
  }

  const alphaFixed = await fixAlpha(doc);
  await doc.transform(
    dedup(),
    join({ keepNamed: false }),
    weld(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, resize: [512, 512] }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizationVolume: 'scene' }),
  );
  const out = path.join(OUT, `map-${entry.id}.glb`);
  await io.write(out, doc);
  const after = stats(doc);
  const bytes = (await fs.stat(out)).size;
  console.log(`map ${entry.id}: ${before.drawCalls} meshes/${before.tris} tris -> ${after.drawCalls} draw calls/${after.tris} tris, cropped ${dropped} nodes, cut-outs ${alphaFixed.cutouts}, shadow decals ${alphaFixed.shadows}, ${(bytes / 1048576).toFixed(2)} MB`);
  return { id: entry.id, label: entry.label, url: `models/map-${entry.id}.glb`, bytes, ...after, credit: credit(doc, file) };
}

async function buildCar(file) {
  const doc = await io.read(path.join(carsDir, file));
  const before = stats(doc);
  const cr = credit(doc, file);
  // LOD wheels are lower-detail duplicates of the real wheels; they would z-fight if shown.
  for (const node of doc.getRoot().listNodes()) if (/wheel_lod/i.test(node.getName())) node.dispose();
  await doc.transform(
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const id = slug(titleCase(cr.title));
  const out = path.join(OUT, `car-${id}.glb`);
  await io.write(out, doc);
  const bytes = (await fs.stat(out)).size;
  const after = stats(doc);
  console.log(`car ${id}: ${before.tris} -> ${after.tris} tris, ${(bytes / 1024).toFixed(0)} KB`);
  return { id, label: titleCase(cr.title), url: `models/car-${id}.glb`, bytes, ...after, credit: cr };
}

await fs.mkdir(OUT, { recursive: true });
const maps = [];
const only = args.only ? args.only.split(',') : null;
const previous = await fs.readFile(path.join(OUT, 'manifest.json'), 'utf8').then(JSON.parse).catch(() => ({ maps: [], cars: [] }));
for (const entry of config.maps) {
  if (only && !only.includes(entry.id)) {
    const prev = previous.maps.find((m) => m.id === entry.id);
    if (prev) maps.push(prev);
    continue;
  }
  maps.push(await buildMap(entry));
}
const carFiles = (await fs.readdir(carsDir)).filter((f) => f.toLowerCase().endsWith('.glb')).sort();
let cars = [];
if (args['skip-cars']) cars = previous.cars;
else for (const f of carFiles) cars.push(await buildCar(f));
await fs.writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ generated: new Date().toISOString(), maps, cars }, null, 2));
console.log(`wrote ${maps.length} map(s), ${cars.length} car(s) to ${OUT}`);
