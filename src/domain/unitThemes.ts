import type { AssignableUnitId, UnitSlug } from '../types/synergy';

export interface UnitThemeConfig {
  id: UnitSlug;
  name: string;
  shortName: string;
  mood: string;
  heroLine: string;
  motifSummary: string;
  accentLabel: string;
  /** Subtle surface and accent tokens — base palette remains black, yellow, and white */
  badgeContainerClass: string;
  badgeContainerOnDarkClass: string;
  badgeIconBgClass: string;
  heroSurfaceClass: string;
  heroBorderClass: string;
  kpiCardAccentClass: string;
  idCardBgClass: string;
  idCardTextClass: string;
  idCardMutedClass: string;
  strokeAccent: string;
  surfaceTint: string;
}

/**
 * Single centralized configuration object for all four Synergy Hub unit themes.
 * Edit copy, palette nuances, or motif labels here to update the entire app.
 */
export const UNIT_THEMES: Record<UnitSlug, UnitThemeConfig> = {
  console: {
    id: 'console',
    name: 'Console',
    shortName: 'Console',
    mood: 'Concentration & precision',
    heroLine: 'Dialled in. Every channel.',
    motifSummary: 'Mixing-desk faders, EQ bars, and VU meters',
    accentLabel: 'Yellow on deep charcoal',
    badgeContainerClass: 'bg-[#191917] text-[#FFC20E] ring-1 ring-[#FFC20E]/25',
    badgeContainerOnDarkClass: 'bg-[#1F1F1C] text-[#FFC20E] ring-1 ring-[#FFC20E]/35',
    badgeIconBgClass: 'bg-[#FFC20E] text-[#0A0A0A]',
    heroSurfaceClass: 'bg-[#141413]',
    heroBorderClass: 'border-[#FFC20E]/30',
    kpiCardAccentClass: 'bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#141413]/[0.035]',
    idCardBgClass: 'bg-[#141413]/92 border-[#FFC20E]/30',
    idCardTextClass: 'text-white',
    idCardMutedClass: 'text-white/70',
    strokeAccent: '#FFC20E',
    surfaceTint: '#1C1C1A',
  },
  'maintenance-electrical': {
    id: 'maintenance-electrical',
    name: 'Maintenance & Electrical',
    shortName: 'Maintenance',
    mood: 'Power & energy',
    heroLine: 'Powered up. Always on.',
    motifSummary: 'Circuit traces, lightning bolt, plug and wire patterns',
    accentLabel: 'Electric yellow on black',
    badgeContainerClass: 'bg-[#0A0A0A] text-[#FFC20E] ring-1 ring-[#FFC20E]/45',
    badgeContainerOnDarkClass: 'bg-[#0A0A0A] text-[#FFC20E] ring-1 ring-[#FFC20E]/55',
    badgeIconBgClass: 'bg-[#FFC20E] text-[#0A0A0A]',
    heroSurfaceClass: 'bg-[#0A0A0A]',
    heroBorderClass: 'border-[#FFC20E]/45',
    kpiCardAccentClass: 'bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#FFC20E]/[0.09]',
    idCardBgClass: 'bg-[#0A0A0A]/94 border-[#FFC20E]/45',
    idCardTextClass: 'text-white',
    idCardMutedClass: 'text-white/70',
    strokeAccent: '#FFC20E',
    surfaceTint: '#0A0A0A',
  },
  'audio-editing': {
    id: 'audio-editing',
    name: 'Audio Editing',
    shortName: 'Audio Editing',
    mood: 'Flow & creativity',
    heroLine: 'Cut clean. Mix smooth.',
    motifSummary: 'Waveforms, timeline clips, and moving playhead',
    accentLabel: 'Yellow with soft warm-grey',
    badgeContainerClass: 'bg-[#ECEBE4] text-[#0A0A0A] ring-1 ring-[#0A0A0A]/10',
    badgeContainerOnDarkClass: 'bg-white/14 text-white ring-1 ring-[#FFC20E]/35',
    badgeIconBgClass: 'bg-[#FFC20E] text-[#0A0A0A]',
    heroSurfaceClass: 'bg-[#201F1C]',
    heroBorderClass: 'border-[#FFC20E]/30',
    kpiCardAccentClass: 'bg-gradient-to-br from-[#FFFFFF] via-[#FAFAF7] to-[#ECEBE4]/65',
    idCardBgClass: 'bg-[#F3F2EC]/88 border-[#0A0A0A]/10',
    idCardTextClass: 'text-[#0A0A0A]',
    idCardMutedClass: 'text-[#5C5C5C]',
    strokeAccent: '#FFC20E',
    surfaceTint: '#ECEBE4',
  },
  'quality-control': {
    id: 'quality-control',
    name: 'Quality Control',
    shortName: 'Quality Control',
    mood: 'Clarity & focus',
    heroLine: 'Checked. Trusted.',
    motifSummary: 'Checkmarks, scanning line, magnifier, and radar ring',
    accentLabel: 'Yellow with crisp white',
    badgeContainerClass: 'bg-[#FFFFFF] text-[#0A0A0A] ring-1 ring-[#0A0A0A]/14 shadow-[0_1px_4px_rgba(10,10,10,0.06)]',
    badgeContainerOnDarkClass: 'bg-white text-[#0A0A0A] ring-1 ring-[#FFC20E]/60',
    badgeIconBgClass: 'bg-[#FFC20E] text-[#0A0A0A]',
    heroSurfaceClass: 'bg-[#111110]',
    heroBorderClass: 'border-white/25',
    kpiCardAccentClass: 'bg-[#FFFFFF]',
    idCardBgClass: 'bg-white/88 border-[#0A0A0A]/12',
    idCardTextClass: 'text-[#0A0A0A]',
    idCardMutedClass: 'text-[#5C5C5C]',
    strokeAccent: '#FFC20E',
    surfaceTint: '#FFFFFF',
  },
};

export const UNIT_THEME_LIST: readonly UnitThemeConfig[] = [
  UNIT_THEMES.console,
  UNIT_THEMES['maintenance-electrical'],
  UNIT_THEMES['audio-editing'],
  UNIT_THEMES['quality-control'],
];

export function isUnitSlugKey(value: string | null | undefined): value is UnitSlug {
  return Boolean(value && Object.prototype.hasOwnProperty.call(UNIT_THEMES, value));
}

export function getUnitTheme(
  unitId: AssignableUnitId | string | null | undefined,
): UnitThemeConfig | null {
  if (!isUnitSlugKey(unitId)) return null;
  return UNIT_THEMES[unitId];
}
