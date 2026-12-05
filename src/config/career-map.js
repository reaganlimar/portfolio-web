// The Experience page is an interactive map: every career event is a location marker. Coordinates
// are pixels of the source map image (`size`).
export const careerMap = {
  image: '/media/career-map.webp',
  size: [960, 640],
  region: 'Experience & Education',
  // How far in the map can be zoomed, relative to the whole map filling the view.
  maxZoom: 2.2,
  // One marker per event, newest first (the order gives each marker its number and its place in the list).
  // `label` is the side its name box sits on; it defaults to the left of the marker.
  stops: [
    { id: 'open-slot', at: [790, 520] },
    { id: 'robloxkeyboard', at: [790, 330] },
    { id: 'fuego', at: [740, 150] },
    { id: 'freelance', at: [170, 330], label: 'right' },
    { id: 'binus', at: [170, 140], label: 'right' },
    { id: 'syafana', at: [170, 520], label: 'right' },
  ],
};
