// Labels live in the translation dictionaries (lib/translations/*.js, under
// `nav.<key>`) rather than here, so every item's label is read via
// t(`nav.${item.key}`) wherever it's rendered — that's also why every key
// below has a matching `nav.*` translation key.
export const MENU_ITEMS = [
  { key: 'games', icon: 'game-controller-outline' },
  { key: 'ebooks', icon: 'book-outline' },
  { key: 'videos', icon: 'film-outline' },
  { key: 'gallery', icon: 'images-outline' },
  { key: 'consult', icon: 'chatbubble-ellipses-outline' },
  { key: 'suggestions', icon: 'bulb-outline' },
  { key: 'about', icon: 'information-circle-outline' },
  { key: 'settings', icon: 'settings-outline' },
];

// The bottom bar: icon-only, Home dead center as the raised, jumping
// indicator.
export const BOTTOM_ITEMS = [
  { key: 'account', icon: 'person-circle-outline' },
  { key: 'notifications', icon: 'notifications-outline' },
  { key: 'home', icon: 'home-outline' },
  { key: 'more', icon: 'ellipsis-horizontal-circle-outline' },
  { key: 'settings', icon: 'settings-outline' },
];
