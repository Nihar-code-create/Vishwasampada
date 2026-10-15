// Vishwasampada Redesign v2 "Fluid Glass" — tokens imported from the Claude
// Design project ("Vishwasampada Redesign v2 Fluid Glass.dc.html"). A bright
// saturated crimson/rose field with drifting blurred light and a white kolam
// line pattern; every surface is a translucent glass tile over it.
export const COLORS = {
  crimson: '#F0185C',
  rose: '#FF5C8A',
  deepMaroon: '#5E0A2E',
  saffron: '#FFB627',
  mango: '#FF7A18',
  jade: '#00C2A8',
  jadeLight: '#8AF0DE',
  jadeInk: '#00473E',
  violet: '#6C4CF1',
  ink: '#2A0D1A',
  mutedInk: '#5A2E40',
  labelPink: '#B0295A',
  plum: '#2A061A',

  // Glass tile recipe — light (default) tiles float on the bright field;
  // dark tiles are for the nav bar and anything over the brightest area.
  glassLightTop: 'rgba(255,255,255,0.88)',
  glassLightBottom: 'rgba(255,255,255,0.78)',
  glassLightBorder: 'rgba(255,255,255,0.8)',
  glassDarkTop: 'rgba(42,6,26,0.5)',
  glassDarkBottom: 'rgba(42,6,26,0.26)',
  glassDarkBorder: 'rgba(255,255,255,0.28)',

  white: '#FFFFFF',
  danger: '#F0185C',

  // Back-compat aliases so every existing call site keeps working —
  // repointed to the new palette rather than renamed everywhere.
  textPrimary: '#2A0D1A',
  textOnDark: '#2A0D1A',
  textAccent: '#FFB627',
  glassBorder: 'rgba(255,255,255,0.8)',
  placeholder: ['#FFE3EC', '#FFF3F6'],
  indicator: ['#FF7A18', '#FFB627'],
  rowGlow: ['rgba(255,182,39,0.3)', 'rgba(108,76,241,0.18)'],
};

export const RADIUS = {
  chip: 12,
  input: 14,
  card: 18,
  pill: 999,
};

export const FONTS = {
  regular: 'NotoSans_400Regular',
  medium: 'NotoSans_500Medium',
  semiBold: 'NotoSans_600SemiBold',
  bold: 'NotoSans_700Bold',
  extraBold: 'NotoSans_800ExtraBold',
  telugu: 'NotoSansTelugu_600SemiBold',
};
