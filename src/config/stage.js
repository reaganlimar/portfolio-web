// Car model settings for the 3D backdrop. The shot list itself (maps, routes, cameras) is in
// config/sequence.js.

export const stage = {
  // The car models use centimetres; they are scaled to metres with this factor.
  unitScale: 100,

  // Where each car's lamps are: [x, y] with x a fraction of the car's width out from its centre
  // line and y a fraction of its height above the road. Measured from straight-on front and rear
  // renders of each model; the depth is found on the body at runtime. Unlisted cars use defaults.
  carLights: {
    'sports-prototype': { head: [0.29, 0.45], tail: [0.325, 0.655] },
    'tuned-muscle': { head: [0.355, 0.5], tail: [0.335, 0.625] },
    'assassin-compact': { head: [0.31, 0.39], tail: [0.36, 0.45] },
    'custom-compact': { head: [0.3, 0.45], tail: [0.35, 0.585] },
    'modified-sports': { head: [0.3, 0.54], tail: [0.315, 0.65] },
    'sport-type-1': { head: [0.33, 0.535], tail: [0.38, 0.645] },
    'sport-type-2': { head: [0.28, 0.445], tail: [0.35, 0.62] },
  },
};
