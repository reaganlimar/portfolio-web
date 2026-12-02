// The Burnout 3: Takedown main-menu loop, rebuilt shot by shot.
//
// Reference: the original menu background is a 30.45 s loop. `ref` on each scene gives the
// matching span of that loop (seconds). The truck shots (3.15-6.33 s: oncoming truck pass and
// the black car's crash into it; 18.43-22.93 s: tanker and snow-plough pile-up) are left out,
// so the loop here runs about 22.8 s.
//
// Maps (public/models/map-*.glb, cropped from the six downloaded tracks):
//   waterfront  - palm-lined harbour boulevard, blue lamp posts, sail roofs   (0.00-3.15)
//   golden-city - street under the elevated deck with neon (6.33-9.37); market street (16.10-18.43)
//   winter-city - canal road under the green steel viaducts                   (9.37-11.80)
//   silver-lake - hill road down to the lake (11.80-13.30); forest chevron bend crash (13.30-14.57)
//   downtown    - under the elevated railway                                   (14.57-16.10)
//   alpine      - wall and chevrons, peak, tunnel, crash at the exit            (22.93-30.45)
//
// Cars: 'hero' is the dark blue Sport Type 1 (the car the menu keeps returning to; the Car
// button swaps it). Other parts: Modified Sports = the bright blue car, Sport Type 2 = the white
// car, Tuned Muscle = the red car, Sports Prototype = the black/white car, compacts = traffic.
//
// Units: metres and seconds. Car: s = distance along the path at the shot's t = 0, v = speed
// (m/s, or [[t, v], ...]), lat = metres right of the path (or keys), yaw = slide angle in degrees
// (+ = nose to the left), sparks = [[t0, t1, side, rate]], crash = { t, vel: [right, up, forward], spin: [pitch, yaw, roll] deg/s }.
// Camera: see stage/shotcam.js. blur = frame-blend amount (or keys). transition: 'cut' | 'flash' | 'blur'.

const looks = {
  waterfront: {
    cover: { amount: 0.4 },
    sky: ['#2f6cc4', '#86b2e6', '#d7e6f0'],
    sun: [230, 52],
    sunColor: '#fff2d8',
    sunIntensity: 2.88,
    hemi: ['#d2e3f4', '#6c6656', 1.89],
    fog: ['#c8d8e4', 220, 1300],
    clouds: 1,
    backdrop: 0.35,
    grade: { saturation: 1.14, contrast: 1.12, tint: '#ffd7a0', tintAmt: 0.04, bloom: 0.3 },
  },
  golden: {
    baked: 1.7,
    cover: { amount: 0.2, sky: '#d0a070' },
    sky: ['#4f7fc0', '#a4c0de', '#e6e2d2'],
    sun: [200, 48],
    sunColor: '#fff0d0',
    sunIntensity: 2.64,
    hemi: ['#d8e0e8', '#5f5a50', 1.81],
    fog: ['#d4d3c8', 160, 950],
    clouds: 0.8,
    backdrop: 0.4,
    grade: { saturation: 1.1, contrast: 1.1, tint: '#ffcf90', tintAmt: 0.05, bloom: 0.34 },
  },
  winter: {
    baked: 1.5,
    cover: { amount: 0.15, sky: '#9aa4b0', ground: '#303438' },
    sky: ['#6f8aab', '#b3c2d2', '#e0e3e6'],
    sun: [160, 32],
    sunColor: '#f4f0e8',
    sunIntensity: 2.04,
    hemi: ['#d0d8e0', '#58585a', 1.96],
    fog: ['#c6ccd2', 140, 850],
    clouds: 1,
    backdrop: 0.5,
    grade: { saturation: 0.98, contrast: 1.1, tint: '#c8d8ff', tintAmt: 0.03, bloom: 0.26 },
  },
  silver: {
    baked: 1.6,
    cover: { amount: 0.3 },
    sky: ['#3570c4', '#8cb4e2', '#dce8f0'],
    sun: [250, 50],
    sunColor: '#fff4dc',
    sunIntensity: 2.76,
    hemi: ['#d6e4f2', '#4e5440', 1.89],
    fog: ['#bfd2e0', 240, 1500],
    clouds: 0.9,
    backdrop: 0.3,
    grade: { saturation: 1.12, contrast: 1.1, tint: '#ffe0b0', tintAmt: 0.03, bloom: 0.28 },
  },
  downtown: {
    cover: { amount: 0.55, sky: '#c89060' },
    sky: ['#3f74c0', '#94b6de', '#dde6ee'],
    sun: [210, 46],
    sunColor: '#fff0d6',
    sunIntensity: 2.64,
    hemi: ['#cfdbe8', '#5a544c', 1.74],
    fog: ['#c4cfd8', 160, 950],
    clouds: 0.9,
    backdrop: 0.4,
    grade: { saturation: 1.06, contrast: 1.12, tint: '#ffd8a8', tintAmt: 0.04, bloom: 0.32 },
  },
  alpine: {
    cover: { amount: 1, sky: '#c09a78', ground: '#3a3430', hemi: 0.8, sun: 0.12 },
    sky: ['#3468c0', '#90b6e4', '#e8eef5'],
    sun: [200, 44],
    sunColor: '#fff6e6',
    sunIntensity: 2.88,
    hemi: ['#dbe6f2', '#5c5a52', 1.89],
    fog: ['#d2dce8', 260, 1800],
    clouds: 0.9,
    backdrop: 0.25,
    grade: { saturation: 1.06, contrast: 1.12, tint: '#fff0d8', tintAmt: 0.03, bloom: 0.3 },
  },
};

// Driving lines, [x, z] in map metres, in driving order.
const paths = {
  // Harbour boulevard centre line (orange double line), westbound; westbound lanes are on the right (+lat).
  waterfront: [[1660, 669.5], [1600, 668.5], [1500, 668], [1400, 668], [1300, 668], [1200, 667], [1100, 667]],
  // Under the elevated deck, east-north-east.
  goldenDeck: [[1110, 1664], [1200, 1640], [1300, 1613], [1400, 1590], [1500, 1566], [1580, 1548], [1660, 1530]],
  // Market street south, then out under the deck onto the main road.
  goldenMarket: [[1785, 1240], [1792, 1277], [1800, 1305], [1806, 1330], [1812, 1354], [1820, 1378], [1828, 1400], [1836, 1425], [1845, 1450], [1862, 1470], [1900, 1472], [1950, 1460], [2000, 1446]],
  // Canal road under the green viaducts, eastbound (eastbound lanes on the right, +lat).
  winterCanal: [[2670, 455], [2700, 425], [2730, 397], [2760, 377], [2800, 360], [2850, 350], [2900, 346], [2950, 346], [3000, 348], [3060, 354]],
  // Hill road into the S-bend (yellow/black chevrons) and down towards the lake, southbound.
  silverBend: [[4150, 1897], [4200, 1902], [4250, 1911], [4285, 1935], [4303, 1975], [4300, 2020], [4285, 2048], [4258, 2072], [4240, 2100], [4230, 2135], [4228, 2170]],
  // Underpass beneath the plaza and the elevated roadway, eastbound (median at z 920).
  downtownL: [[-2310, 920], [-2250, 920], [-2200, 919], [-2150, 918], [-2100, 918], [-2050, 920], [-2000, 922]],
  // Approach, the western tunnel bore, and out to the interchange.
  alpineTunnel: [[1430, 280], [1448, 318], [1466, 352], [1481, 383], [1496, 409], [1518, 440], [1540, 465], [1552, 480], [1564, 494], [1580, 516], [1590, 541], [1600, 566], [1606.5, 585], [1613, 615], [1620, 650]],
};

// The market street sits in the open, so it needs less lift than the street under the deck.
looks.goldenMarket = { ...looks.golden, baked: 1.3 };

export const sequence = {
  manifest: 'models/manifest.json',
  hero: 'sport-type-1',
  scenes: [
    {
      // 0.00-3.15: low camera racing just ahead of the pack, rolling as it swings across them.
      id: 'waterfront-pack',
      ref: [0, 3.15],
      map: 'waterfront',
      y: 97,
      path: paths.waterfront,
      duration: 3.15,
      look: looks.waterfront,
      blur: 0.34,
      transition: 'cut',
      cars: [
        { car: 'modified-sports', s: 40, v: 44, lat: [[0, 6.6], [1.4, 5.8], [2.2, 4.4], [3.15, 4.0]] },
        { car: 'sport-type-2', s: 41.5, v: [[0, 44], [0.5, 41], [1.2, 37]], lat: [[0, 3.3], [0.6, 2.2], [1.1, 1.6]] },
        { car: 'hero', s: 31, v: 48, lat: [[0, 9.6], [1.5, 8.8], [3.15, 8.0]] },
      ],
      camera: {
        mode: 'path',
        ref: 0,
        shake: 0.03,
        keys: [
          { t: 0, at: [7, 5.0, 0.55], look: [0, 5.0, 0.62], roll: -4, fov: 46 },
          { t: 0.5, at: [6.5, 5.8, 0.5], look: [0, 5.8, 0.6], roll: -10, fov: 47 },
          { t: 1.0, at: [6.2, 5.2, 0.45], look: [-1, 7.4, 0.5], roll: 16, fov: 50 },
          { t: 1.5, at: [5.5, 5.4, 0.45], look: [-1.5, 8.2, 0.5], roll: 22, fov: 50 },
          { t: 2.0, at: [4.2, 7.6, 0.55], look: [-2, 7.8, 0.6], roll: 10, fov: 50 },
          { t: 2.5, at: [9, 6.2, 0.9], look: [0, 6.0, 0.7], roll: -2, fov: 44 },
          { t: 3.15, at: [11, 6.0, 1.0], look: [0, 6.0, 0.75], roll: -1, fov: 44 },
        ],
      },
    },
    {
      // 6.33-9.37: low chase behind the hero under the deck; it trades paint with the red car.
      id: 'golden-deck-chase',
      ref: [6.33, 9.37],
      map: 'golden-city',
      y: 11.7,
      path: paths.goldenDeck,
      duration: 3.04,
      look: looks.golden,
      blur: 0.34,
      transition: 'cut',
      cars: [
        { car: 'hero', s: 40, v: 40, lat: [[0, 3], [1.2, 2.2], [1.5, 2.6], [3.04, 2.2]], sparks: [[1.2, 1.45, 'fl', 1.5]] },
        { car: 'tuned-muscle', s: 52, v: 37.5, lat: [[0, -1], [1.3, 0.4], [1.6, 1.4], [3.04, 1.8]], sparks: [[1.2, 1.45, 'right', 1]] },
        { car: 'sports-prototype', s: 76, v: 37, lat: -2.6 },
      ],
      camera: {
        mode: 'car',
        car: 0,
        shake: 0.025,
        keys: [
          { t: 0, at: [-1.3, 0.7, -3.9], look: [0.3, 0.6, 4], roll: 3, fov: 52 },
          { t: 0.6, at: [-1.9, 0.75, -3.7], look: [0.6, 0.6, 5], roll: 2, fov: 52 },
          { t: 1.5, at: [-0.9, 0.85, -4.5], look: [0.2, 0.7, 4], roll: -2, fov: 50 },
          { t: 2.4, at: [-0.7, 0.9, -4.9], look: [0.3, 0.7, 5], roll: -3, fov: 50 },
          { t: 3.04, at: [-0.6, 0.9, -5.1], look: [0.4, 0.7, 5], roll: -2, fov: 50 },
        ],
      },
    },
    {
      // 9.37-11.80: camera tucked by the blue car's right rear wheel; the white car squeezes past.
      id: 'winter-canal',
      ref: [9.37, 11.8],
      map: 'winter-city',
      y: 17.8,
      path: paths.winterCanal,
      duration: 2.43,
      look: looks.winter,
      blur: 0.4,
      transition: 'cut',
      cars: [
        { car: 'modified-sports', s: 5, v: 39, lat: 6.0 },
        { car: 'tuned-muscle', s: 30, v: 38, lat: 3.0 },
        { car: 'sport-type-2', s: 17, v: [[0, 41], [1.4, 40], [2.43, 39]], lat: [[0, 1.6], [1.0, 1.7], [1.35, 1.9], [1.6, 1.6]] },
      ],
      camera: {
        mode: 'car',
        car: 0,
        shake: 0.03,
        keys: [
          { t: 0, at: [-1.9, 0.5, -3.7], look: [-1.4, 0.7, 12], roll: 5, fov: 56 },
          { t: 1.2, at: [-1.8, 0.48, -3.5], look: [-1.8, 0.7, 12], roll: 3, fov: 56 },
          { t: 2.43, at: [-2.0, 0.52, -3.9], look: [-2.2, 0.8, 12], roll: 7, fov: 56 },
        ],
      },
    },
    {
      // 11.80-13.30: camera on the tarmac at the lane edge; cars blast past it and away downhill.
      id: 'silver-crest',
      ref: [11.8, 13.3],
      map: 'silver-lake',
      path: paths.silverBend,
      duration: 1.5,
      look: looks.silver,
      blur: 0.22,
      transition: 'cut',
      cars: [
        { car: 'sport-type-2', s: 262, v: 44, lat: 1 },
        { car: 'modified-sports', s: 250, v: 45, lat: -0.8 },
        { car: 'tuned-muscle', s: 168, v: 47, lat: -1.0 },
        { car: 'assassin-compact', s: 150, v: 44, lat: 0.8 },
      ],
      camera: {
        mode: 'path',
        shake: 0.01,
        keys: [
          { t: 0, at: [200, -3.0, 0.24], look: [290, 0, 1.4], roll: 0, fov: 58 },
          { t: 1.5, at: [200, -3.0, 0.24], look: [290, 0.4, 1.5], roll: 0, fov: 58 },
        ],
      },
    },
    {
      // 13.30-14.57: blue car punts the red car at the chevron bend, whip pan to the wreck sliding past.
      id: 'silver-bend-crash',
      ref: [13.3, 14.57],
      map: 'silver-lake',
      path: paths.silverBend,
      duration: 1.27,
      look: looks.silver,
      blur: [[0, 0.3], [0.32, 0.72], [0.5, 0.32]],
      transition: 'cut',
      cars: [
        { car: 'tuned-muscle', s: 110, v: [[0, 38], [1.27, 16]], lat: [[0, -1.15], [0.4, -2.5], [1.27, -7]], yaw: [[0, 0], [0.25, 0], [0.6, -70], [1.27, -150]], sparks: [[0.15, 0.4, 'right', 2]] },
        { car: 'modified-sports', s: 106, v: 40, lat: [[0, 1.15], [0.18, 0.3], [0.5, 0.6], [1.27, 0.8]], sparks: [[0.12, 0.35, 'fl', 2]] },
        { car: 'sport-type-2', s: 90, v: [[0, 40], [1.27, 26]], lat: [[0, 1.5], [0.7, -1.5], [1.27, -4]], yaw: [[0.5, 0], [1.27, 35]], sparks: [[0.6, 1.27, 'left', 1.5]] },
        { car: 'hero', s: 60, v: 42, lat: 2 },
      ],
      camera: {
        mode: 'path',
        lag: 0.05,
        shake: 0.03,
        keys: [
          { t: 0, at: [128, -3, 0.45], look: [110, 0.5, 0.6], roll: 4, fov: 55 },
          { t: 0.32, at: [133, -3, 0.5], look: [122, -1, 0.6], roll: 8, fov: 55 },
          { t: 0.45, at: [140, 3.4, 1.0], look: [138, -6, 0.7], roll: 0, fov: 52 },
          { t: 1.27, at: [140, 3.6, 1.05], look: [142, -6, 0.7], roll: -2, fov: 52 },
        ],
      },
    },
    {
      // 14.57-16.10: rear-quarter close-up of the hero under the railway; a wreck ahead.
      id: 'downtown-railway',
      ref: [14.57, 16.1],
      map: 'downtown',
      y: 95.5,
      path: paths.downtownL,
      duration: 1.53,
      look: looks.downtown,
      blur: 0.38,
      transition: 'cut',
      cars: [
        { car: 'hero', s: 40, v: 40, lat: 6.5 },
        { car: 'tuned-muscle', s: 75, v: 33, lat: 9 },
        { car: 'custom-compact', s: 92, v: 30, lat: 4.5, crash: { t: 0.5, vel: [-3, 5, -6], spin: [200, 90, 300] } },
      ],
      camera: {
        mode: 'car',
        car: 0,
        shake: 0.03,
        keys: [
          { t: 0, at: [1.7, 0.65, -4.0], look: [-0.6, 0.6, 10], roll: 6, fov: 56 },
          { t: 0.5, at: [0.1, 0.7, -4.5], look: [-0.2, 0.6, 10], roll: 1, fov: 56 },
          { t: 1.0, at: [-1.4, 0.72, -4.3], look: [0.6, 0.6, 9], roll: -5, fov: 56 },
          { t: 1.53, at: [-1.6, 0.75, -4.2], look: [0.8, 0.6, 9], roll: -6, fov: 56 },
        ],
      },
    },
    {
      // 16.10-18.43: bumper-height rush down the market street, rolling, out under the deck.
      id: 'golden-market',
      ref: [16.1, 18.43],
      map: 'golden-city',
      y: 15.8,
      path: paths.goldenMarket,
      duration: 2.33,
      look: looks.goldenMarket,
      blur: 0.45,
      transition: 'cut',
      cars: [],
      camera: {
        mode: 'path',
        shake: 0.03,
        keys: [
          { t: 0, at: [5, 0.5, 0.35], look: [17, 0.2, 1.1], roll: -8, fov: 60 },
          { t: 0.6, at: [28, -0.4, 0.38], look: [40, -0.8, 1.2], roll: 10, fov: 60 },
          { t: 1.2, at: [52, 0.6, 0.36], look: [64, 1.0, 1.1], roll: -12, fov: 60 },
          { t: 1.8, at: [76, -0.2, 0.4], look: [88, -0.5, 1.4], roll: 8, fov: 60 },
          { t: 2.33, at: [97, 0.3, 0.42], look: [109, 0.6, 1.3], roll: -6, fov: 60 },
        ],
      },
    },
    {
      // 22.93-23.50: low and fast along the wall, chevrons ahead.
      id: 'alpine-wall',
      ref: [22.93, 23.5],
      map: 'alpine',
      y: 30,
      path: paths.alpineTunnel,
      duration: 0.57,
      look: looks.alpine,
      blur: 0.45,
      transition: 'cut',
      cars: [{ car: 'tuned-muscle', s: 10, v: 42, lat: -2.5 }, { car: 'sports-prototype', s: 62, v: 38, lat: 1, crash: { t: 0.1, vel: [2, 6, -4], spin: [260, 60, 380] } }],
      camera: {
        mode: 'path',
        ref: 0,
        shake: 0.03,
        keys: [
          { t: 0, at: [-3, 1.5, 0.5], look: [25, -0.5, 1.2], roll: 6, fov: 58 },
          { t: 0.57, at: [-2, 1.2, 0.5], look: [25, -0.2, 1.2], roll: 8, fov: 58 },
        ],
      },
    },
    {
      // 23.50-24.93: roadside camera under the peak swings with the cars as they blast by.
      id: 'alpine-peak-pan',
      ref: [23.5, 24.93],
      map: 'alpine',
      y: 30,
      path: paths.alpineTunnel,
      duration: 1.43,
      look: looks.alpine,
      blur: 0.4,
      lag: 0.06,
      transition: 'cut',
      cars: [
        { car: 'sport-type-2', s: 24, v: 42, lat: 2 },
        { car: 'sport-type-1', s: 4, v: 45, lat: -1.5 },
        { car: 'tuned-muscle', s: 0, v: 46, lat: 1.5 },
      ],
      camera: {
        mode: 'path',
        lookCar: 1,
        lag: 0.06,
        keys: [
          { t: 0, at: [52, -6.5, 1.2], look: [0, 0.6, 0], roll: 0, fov: 50 },
          { t: 1.43, at: [52, -6.5, 1.2], look: [0, 0.6, 0], roll: 0, fov: 50 },
        ],
      },
    },
    {
      // 24.93-25.73: blurred whip pan that carries straight into the tunnel.
      id: 'alpine-whip',
      ref: [24.93, 25.73],
      map: 'alpine',
      y: 30,
      path: paths.alpineTunnel,
      duration: 0.8,
      look: looks.alpine,
      blur: 0.75,
      transition: 'blur',
      cars: [{ car: 'hero', s: 95, v: 44, lat: -1.5 }],
      camera: {
        mode: 'path',
        lookCar: 0,
        lag: 0.04,
        keys: [
          { t: 0, at: [118, 6, 0.8], look: [0, 0.5, 0], roll: -6, fov: 48 },
          { t: 0.8, at: [118, 6, 0.8], look: [0, 0.5, 0], roll: -6, fov: 48 },
        ],
      },
    },
    {
      // 25.73-27.93: inside the tunnel, a car grinds the wall in sparks; out into daylight and chevrons.
      id: 'alpine-tunnel',
      ref: [25.73, 27.93],
      map: 'alpine',
      y: 25,
      path: paths.alpineTunnel,
      duration: 2.2,
      look: looks.alpine,
      blur: 0.42,
      transition: 'cut',
      cars: [
        { car: 'sports-prototype', s: 150, v: 40, lat: [[0, 2.5], [0.4, 4.2]], sparks: [[0.2, 0.9, 'right', 2]] },
        { car: 'hero', s: 140, v: 44, lat: -1 },
        { car: 'tuned-muscle', s: 185, v: 40, lat: 0.5 },
      ],
      camera: {
        mode: 'path',
        ref: 1,
        shake: 0.035,
        keys: [
          { t: 0, at: [-6, -2.6, 0.45], look: [10, 1.5, 0.8], roll: 8, fov: 56 },
          { t: 0.8, at: [-5, -2.2, 0.5], look: [12, 1.5, 0.8], roll: 4, fov: 56 },
          { t: 1.5, at: [-7, -1, 0.6], look: [14, 0.5, 1], roll: 9, fov: 56 },
          { t: 2.2, at: [-8, -0.5, 0.7], look: [16, 0.5, 1.2], roll: 12, fov: 56 },
        ],
      },
    },
    {
      // 27.93-30.45: low over the hero's shoulder; a rival flips ahead and the screen fills with sparks.
      id: 'alpine-exit-crash',
      ref: [27.93, 30.45],
      map: 'alpine',
      y: 20,
      path: paths.alpineTunnel,
      duration: 2.52,
      look: looks.alpine,
      blur: [[0, 0.4], [2.0, 0.45], [2.52, 0.8]],
      transition: 'cut',
      cars: [
        { car: 'hero', s: 255, v: 40, lat: 1.5 },
        { car: 'custom-compact', s: 280, v: 34, lat: -1, crash: { t: 0.5, vel: [-3, 6, -8], spin: [320, 120, 520] } },
        { car: 'sport-type-2', s: 294, v: 35, lat: 2.5, sparks: [[1.6, 2.52, 'left', 2]] },
      ],
      camera: {
        mode: 'car',
        car: 0,
        shake: 0.03,
        keys: [
          { t: 0, at: [-1.8, 0.55, -4.0], look: [-1.6, 0.7, 12], roll: 10, fov: 56 },
          { t: 1.2, at: [-1.7, 0.55, -4.2], look: [-2.0, 0.8, 12], roll: 8, fov: 56 },
          { t: 2.0, at: [-1.6, 0.6, -3.2], look: [-3.0, 0.8, 9], roll: 14, fov: 58 },
          { t: 2.52, at: [-1.7, 0.65, -1.8], look: [-4.0, 0.6, 7], roll: 22, fov: 62 },
        ],
      },
    },
  ],
};
