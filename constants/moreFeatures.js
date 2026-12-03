import { COLORS } from './theme';

// Shared by MorePage (grid) and UniqueFeaturesRow (Home horizontal scroll)
// so the two stay in sync — one source of truth for which features exist,
// their icon/gradient, and which More-page dialog each one opens.
export const MORE_FEATURES = [
  {
    key: 'careerPlanner',
    captionKey: 'more.careerPlanner',
    icon: 'map',
    gradient: [COLORS.violet, COLORS.jade],
  },
  {
    key: 'strictMode',
    captionKey: 'more.focusMode',
    icon: 'shield-checkmark',
    gradient: [COLORS.violet, '#9B7BFF'],
  },
  {
    key: 'waterReminders',
    captionKey: 'more.waterReminders',
    icon: 'water',
    gradient: ['#5CC8FF', '#0EA5E9'],
  },
  {
    key: 'screenTime',
    captionKey: 'more.screenTime',
    icon: 'time',
    // Overrides the default white icon tint below — the jadeLight->jade
    // gradient here is light enough that white reads poorly on it.
    iconColor: COLORS.jadeInk,
    gradient: [COLORS.jadeLight, COLORS.jade],
  },
  {
    key: 'saveElectricity',
    captionKey: 'more.saveElectricity',
    icon: 'flash',
    gradient: [COLORS.mango, COLORS.saffron],
  },
];
