export const MENU_ITEMS = [
  { key: 'games', label: 'Games', icon: 'game-controller-outline' },
  { key: 'ebooks', label: 'E-Books', icon: 'book-outline' },
  { key: 'videos', label: 'Videos', icon: 'film-outline' },
  { key: 'gallery', label: 'Gallery', icon: 'images-outline' },
  { key: 'consult', label: 'Consult Psychologist', icon: 'chatbubble-ellipses-outline' },
  { key: 'about', label: 'About', icon: 'information-circle-outline' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline' },
];

// The bottom bar: icon-only, Home dead center as the raised, jumping
// indicator.
export const BOTTOM_ITEMS = [
  { key: 'account', label: 'Account', icon: 'person-circle-outline' },
  { key: 'notifications', label: 'Notifications', icon: 'notifications-outline' },
  { key: 'home', label: 'Home', icon: 'home-outline' },
  { key: 'more', label: 'More', icon: 'ellipsis-horizontal-circle-outline' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline' },
];

export const PAGE_LABELS = {
  home: 'Home',
  notifications: 'Notifications',
  account: 'Account',
  ...Object.fromEntries(MENU_ITEMS.map((item) => [item.key, item.label])),
};
