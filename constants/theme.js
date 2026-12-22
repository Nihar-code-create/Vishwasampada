// Vishwasampada theme v3 "Paper and Ink" — matches the marketing website's
// dark theme: a warm near-black field, warm off-white text, a single clay
// accent, and dark frosted-glass tiles. Replaces the previous "Fluid Glass"
// redesign (bright crimson/saffron field with light glass tiles).
//
// Every old key name is kept and repointed to the new palette — rather than
// renamed across the ~120 files that import COLORS — the same strategy the
// previous redesign used. New code should prefer the plain names at the top
// (bg, grey100..grey800, accent, accentStrong, accentDim, accentSoft,
// accentOn) over the legacy aliases below them.
export const COLORS = {
  // ---- current tokens ----
  bg: '#1a1917',
  bgElevated: '#211f1d',
  bgElevated2: '#2a2724',

  // 100 is primary text, 800 is the most subtle surface.
  grey100: '#f2efe7',
  grey300: '#cfcac0',
  grey500: '#9b978e',
  grey700: '#4a4741',
  grey800: '#312e2a',

  accent: '#d97757',
  accentStrong: '#e79070',
  accentDim: '#a85538',
  accentSoft: 'rgba(217, 119, 87, 0.18)',
  // Text/icons placed on top of a solid accent fill.
  accentOn: '#1a1917',

  // Dark frosted glass — the one recipe used everywhere now (no separate
  // "light tile" look). Kept as a top/bottom pair for the subtle gradient
  // GlassSurface already draws.
  glassTop: 'rgba(255, 255, 255, 0.09)',
  glassBottom: 'rgba(255, 255, 255, 0.05)',
  glassBorder2: 'rgba(255, 255, 255, 0.11)',
  glassHighlight: 'rgba(255, 255, 255, 0.16)',

  // The website's "brushed satin" page background: a near-invisible
  // diagonal grain plus one soft sheen rising from the lower-left corner.
  // Kept this close to invisible on purpose — the grain should read as a
  // brushed surface catching light, not as stripes.
  satinSheen: 'rgba(255, 255, 255, 0.05)',
  satinGrainA: 'rgba(255, 255, 255, 0.07)',
  satinGrainB: 'rgba(0, 0, 0, 0.18)',

  scrim: 'rgba(5, 6, 7, 0.78)',
  // The bundle detail view's own backdrop — a solid wash with no card and
  // no blur behind it, so it needs to be near-opaque on its own to hold
  // contrast for the content floating on top of it.
  viewWash: 'rgba(16, 15, 14, 0.94)',
  surfaceSolid: 'rgba(16, 18, 21, 0.82)',
  surfaceSolidStrong: 'rgba(15, 17, 20, 0.94)',

  // ---- legacy aliases (repointed, not removed — ~120 files reference
  // these by name) ----
  crimson: '#d97757',
  rose: '#e79070',
  deepMaroon: '#1a1917',
  saffron: '#a85538',
  mango: '#d97757',
  jade: '#d97757',
  jadeLight: '#e79070',
  jadeInk: '#a85538',
  violet: '#a85538',
  ink: '#f2efe7',
  mutedInk: '#cfcac0',
  labelPink: '#d97757',
  plum: '#211f1d',

  // Glass tile recipe — both tones now resolve to the same dark-glass
  // look; kept as two names only because ~120 call sites pass tone="light"
  // or tone="dark" to GlassSurface.
  glassLightTop: 'rgba(255,255,255,0.09)',
  glassLightBottom: 'rgba(255,255,255,0.05)',
  glassLightBorder: 'rgba(255,255,255,0.11)',
  glassDarkTop: 'rgba(255,255,255,0.07)',
  glassDarkBottom: 'rgba(255,255,255,0.04)',
  glassDarkBorder: 'rgba(255,255,255,0.11)',

  white: '#FFFFFF',
  danger: '#e5484d',

  textPrimary: '#f2efe7',
  textOnDark: '#f2efe7',
  textAccent: '#d97757',
  glassBorder: 'rgba(255,255,255,0.11)',
  placeholder: ['#2a2724', '#312e2a'],
  indicator: ['#d97757', '#e79070'],
  rowGlow: ['rgba(217,119,87,0.18)', 'rgba(217,119,87,0.06)'],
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
//
// Latin now uses Manrope (the website's body font) instead of NotoSans —
// the other four scripts stay on NotoSans since Manrope has no Telugu/
// Devanagari/Tamil/Kannada glyphs.
export const FONT_FAMILIES = {
  latin: {
    regular: 'Manrope_400Regular',
    medium: 'Manrope_500Medium',
    semiBold: 'Manrope_600SemiBold',
    bold: 'Manrope_700Bold',
    extraBold: 'Manrope_800ExtraBold',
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

// The website's editorial serif, used only for prominent headings (app
// header title, page titles) — Latin-only by design, so never used for
// translated (non-Latin) text.
export const DISPLAY_FONT = {
  regular: 'Newsreader_400Regular',
  medium: 'Newsreader_500Medium',
  semiBold: 'Newsreader_600SemiBold',
  bold: 'Newsreader_700Bold',
};
