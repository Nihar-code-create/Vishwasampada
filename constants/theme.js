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

// One weight map per script — a translated screen picks the right one via
// useLanguage()'s `fonts` (keyed by each language's `fontKey` in
// constants/languages.js) instead of the plain Latin FONTS below, which
// everything not yet translated keeps using as-is.
export const FONT_FAMILIES = {
  latin: {
    regular: 'NotoSans_400Regular',
    medium: 'NotoSans_500Medium',
    semiBold: 'NotoSans_600SemiBold',
    bold: 'NotoSans_700Bold',
    extraBold: 'NotoSans_800ExtraBold',
  },
  // No extraBold weight loaded for these four — nothing in the app renders
  // fonts.extraBold for a translated string, so it just falls back to the
  // bold file already loaded rather than pulling in a whole unused weight.
  telugu: {
    regular: 'NotoSansTelugu_400Regular',
    medium: 'NotoSansTelugu_500Medium',
    semiBold: 'NotoSansTelugu_600SemiBold',
    bold: 'NotoSansTelugu_700Bold',
    extraBold: 'NotoSansTelugu_700Bold',
  },
  devanagari: {
    regular: 'NotoSansDevanagari_400Regular',
    medium: 'NotoSansDevanagari_500Medium',
    semiBold: 'NotoSansDevanagari_600SemiBold',
    bold: 'NotoSansDevanagari_700Bold',
    extraBold: 'NotoSansDevanagari_700Bold',
  },
  tamil: {
    regular: 'NotoSansTamil_400Regular',
    medium: 'NotoSansTamil_500Medium',
    semiBold: 'NotoSansTamil_600SemiBold',
    bold: 'NotoSansTamil_700Bold',
    extraBold: 'NotoSansTamil_700Bold',
  },
  kannada: {
    regular: 'NotoSansKannada_400Regular',
    medium: 'NotoSansKannada_500Medium',
    semiBold: 'NotoSansKannada_600SemiBold',
    bold: 'NotoSansKannada_700Bold',
    extraBold: 'NotoSansKannada_700Bold',
  },
};

export function getFontFamilies(fontKey) {
  return FONT_FAMILIES[fontKey] || FONT_FAMILIES.latin;
}

export const FONTS = FONT_FAMILIES.latin;
