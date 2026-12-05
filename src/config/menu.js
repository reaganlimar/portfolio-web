export const menuHeading = 'Select Option';

// Set `hidden: true` to take a page out of the menu and its route.
const allMenu = [
  {
    id: 'profile',
    label: 'About Me',
    heading: 'Driver Profile',
    type: 'profile',
    data: 'profile',
    scene: 'sunset',
    info: 'Meet the driver behind the wheel. Background, details and technical skills',
  },
  {
    id: 'projects',
    label: 'Projects',
    heading: 'Select Project',
    type: 'projects',
    data: 'projects',
    scene: 'night',
    info: 'Browse builds, prototypes and shipped projects. Pick one to view the full breakdown',
  },
  {
    id: 'experience',
    label: 'Experience',
    heading: 'Career Record',
    type: 'timeline',
    data: 'experience',
    scene: 'dawn',
    info: 'Work, team projects, organizations and leadership. Every event on the record',
  },
  {
    id: 'creative',
    label: 'Creative Work',
    heading: 'Showroom',
    type: 'gallery',
    hidden: true, // placeholder content until real pieces are added
    data: 'creative',
    scene: 'violet',
    info: 'Photography, graphic design and branding. Step into the showroom',
  },
  {
    id: 'contact',
    label: 'Contact',
    heading: 'Online Lobby',
    type: 'contact',
    data: 'contact',
    scene: 'neon',
    info: 'Open a channel. Email, LinkedIn, GitHub and more',
  },
];

export const menu = allMenu.filter((m) => !m.hidden);
