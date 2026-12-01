import { contactScreen } from './contact.js';
import { extrasScreen } from './extras.js';
import { galleryScreen } from './gallery.js';
import { profileScreen } from './profile.js';
import { projectsScreen } from './projects.js';
import { timelineScreen } from './timeline.js';

export { titleScreen } from './title.js';
export { menuScreen } from './menu.js';
export { hubScreen } from './hub.js';

export const screenTypes = {
  profile: profileScreen,
  projects: projectsScreen,
  timeline: timelineScreen,
  gallery: galleryScreen,
  contact: contactScreen,
  extras: extrasScreen,
};
