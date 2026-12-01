// Layout of the 3D backdrop. Positions are metres in the optimized map
// (built by scripts/optimize-assets.mjs from the downloaded Downtown track).

export const stage = {
  manifest: 'models/manifest.json',
  map: 'downtown',
  car: 'sports-prototype',
  // The FBX exports use centimetres; the optimizer bakes the map to metres with this factor.
  unitScale: 100,

  // Where the hero car parks: right-hand lane of the boulevard, facing back up the street (-x).
  mark: { x: -2560, z: 880, heading: -Math.PI / 2 },

  // The car cruises in from further down the boulevard, then brakes onto the mark.
  // distance/brake in metres, speed in m/s, start in seconds after the intro begins.
  drive: { distance: 112, brake: 52, speed: 24, start: 0.6 },

  fog: { near: 45, far: 720 },
  // Only geometry this close to the mark is used for ground contact.
  groundRadius: 160,

  // Phase 1: high establishing shot gliding up the boulevard (world space).
  establish: {
    duration: 5.2,
    from: { pos: [-2738, 124, 893], look: [-2470, 100, 884] },
    to: { pos: [-2648, 109, 888], look: [-2530, 101, 882] },
  },

  // Car-relative shots. az: degrees around the car (0 = in front, +90 = its left side),
  // dist/height in metres, look: aim height above the road, frame: 1 pushes the car to the right third.
  shots: {
    reveal: { az: 42, dist: 8.2, height: 0.62, look: 0.55, fov: 40, frame: 1 },
    side: { az: 92, dist: 8.4, height: 1.05, look: 0.6, fov: 38, frame: 1 },
    rear: { az: 178, dist: 8.6, height: 1.25, look: 0.65, fov: 38, frame: 1 },
    hero: { az: -30, dist: 7.3, height: 0.85, look: 0.62, fov: 36, frame: 1 },
    profile: { az: -88, dist: 7.4, height: 1.0, look: 0.6, fov: 34, frame: 1 },
    trail: { az: -150, dist: 7.0, height: 1.35, look: 0.7, fov: 38, frame: 1 },
    high: { az: -40, dist: 9.2, height: 3.1, look: 0.4, fov: 38, frame: 1 },
    low: { az: -14, dist: 5.4, height: 0.42, look: 0.55, fov: 40, frame: 1 },
    chase: { az: 160, dist: 6.2, height: 0.7, look: 0.6, fov: 38, frame: 1 },
  },

  // Which shot each existing background scene uses (scene names come from config/scenes.js).
  sceneShots: { dusk: 'hero', sunset: 'profile', night: 'trail', dawn: 'high', violet: 'low', neon: 'chase', storm: 'profile' },

  // Optional per-car light placement overrides (fractions of the car's size); defaults suit most cars.
  carLights: {},
};
