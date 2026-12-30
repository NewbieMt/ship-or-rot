/**
 * High-contrast palettes for all 3 biomes, Megacave ink/jade parchment mode,
 * and Colorblind High-Contrast overrides.
 *
 * Strict luminance separation:
 *   - Background / void: darkest (L ~ 5% - 14%)
 *   - Floor grid / PCB traces / line numbers: low-mid (L ~ 16% - 28%)
 *   - Props / core frame / decals: mid (L ~ 28% - 48%)
 *   - Heroes / allies / enemies: high contrast w/ dark outer halos
 *   - Hazards / projectiles / crits / weakpoints: brightest & sharpest
 */

import { PALETTE } from '../core/constants';
import type { BiomeId, ColorRole, RenderSettings, SeveritySigil } from '../core/types';

export type BiomeVariantKey =
  | 'legacy_monolith'
  | 'node_modules_abyss'
  | 'ai_slop_singularity'
  | 'megacave_legacy_monolith'
  | 'megacave_node_modules_abyss'
  | 'megacave_ai_slop_singularity';

export interface ResolvedPalette {
  variantKey: BiomeVariantKey;
  biome: BiomeId;
  megacave: boolean;
  colorblind: boolean;

  // Background & terminal drafting table
  voidBg: string;
  arenaBg: string;
  arenaBgCenter: string;
  gutterBg: string;
  gutterBorder: string;
  gutterText: string;
  gutterAccent: string;
  gridMinor: string;
  gridMajor: string;
  tracePrimary: string;
  traceSecondary: string;
  padFill: string;
  headerText: string;

  // Arena frame / boundary
  wallOuter: string;
  wallInner: string;
  wallGlow: string;
  wallCorner: string;

  // Atmosphere & Post-FX tinting
  biomeAccent: string;
  biomeSecondary: string;
  ambientLightColor: string;
  ambientLightAlpha: number;
  bloomTint: readonly [number, number, number];
  vignetteColor: readonly [number, number, number];
  vignetteStrength: number;
  scanlineAlpha: number;
  haloColor: string;
  haloWidthBonus: number;

  // Diff & decal colors
  diffPlus: string;
  diffMinus: string;
  decalInk: string;
  decalParchment: string;

  // Semantic roles
  roles: Record<ColorRole, string>;
  roleCore: Record<ColorRole, string>;
  roleHalo: Record<ColorRole, string>;
  sigils: Record<SeveritySigil, string>;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const n = parseInt(clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const n = parseInt(clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  const a = hexA.charCodeAt(0) === 35 ? hexA.slice(1) : hexA;
  const b = hexB.charCodeAt(0) === 35 ? hexB.slice(1) : hexB;
  const na = parseInt(a, 16);
  const nb = parseInt(b, 16);
  const ar = (na >> 16) & 255;
  const ag = (na >> 8) & 255;
  const ab = na & 255;
  const br = (nb >> 16) & 255;
  const bg = (nb >> 8) & 255;
  const bb = nb & 255;
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function buildBaseRoles(colorblind: boolean, megacave: boolean): {
  roles: Record<ColorRole, string>;
  roleCore: Record<ColorRole, string>;
  roleHalo: Record<ColorRole, string>;
  sigils: Record<SeveritySigil, string>;
} {
  const halo = colorblind ? '#040507' : '#090b10';
  if (colorblind) {
    // High-contrast Okabe-Ito-inspired separation with vivid cores and dark halos
    const roles: Record<ColorRole, string> = {
      ponytail: '#5CEEFF',
      caveman: '#FFB020',
      megacave: '#2DD4BF',
      emerald: '#2DD4BF',
      gold: '#FFE14D',
      bug: '#FF4F2B',
      risk: '#FFD000',
      nit: '#4DA6FF',
      question: '#DFB3FF',
      core: '#7DF9FF',
      neutral: '#CBD5E1',
      chalk: '#FFFFFF',
      crimson: '#FF3D71',
    };
    return {
      roles,
      roleCore: {
        ponytail: '#ECFEFF',
        caveman: '#FFF7DC',
        megacave: '#CCFBF1',
        emerald: '#E6FFFA',
        gold: '#FFFFE0',
        bug: '#FFF0EC',
        risk: '#FFFCE0',
        nit: '#EFF6FF',
        question: '#FAF5FF',
        core: '#FFFFFF',
        neutral: '#F8FAFC',
        chalk: '#FFFFFF',
        crimson: '#FFF0F5',
      },
      roleHalo: {
        ponytail: halo,
        caveman: halo,
        megacave: '#041210',
        emerald: '#041210',
        gold: '#171204',
        bug: '#1A0402',
        risk: '#171200',
        nit: '#040B1A',
        question: '#14051F',
        core: '#031217',
        neutral: halo,
        chalk: halo,
        crimson: '#1A040C',
      },
      sigils: {
        bug: '#FF4F2B',
        risk: '#FFD000',
        nit: '#4DA6FF',
        question: '#DFB3FF',
        none: '#94A3B8',
      },
    };
  }

  const roles: Record<ColorRole, string> = {
    ponytail: PALETTE.ponytailCyan,
    caveman: PALETTE.cavemanAmber,
    megacave: PALETTE.megacaveJade,
    emerald: megacave ? '#34D399' : PALETTE.ponytailEmerald,
    gold: '#FBBF24',
    bug: PALETTE.sigilBug,
    risk: PALETTE.sigilRisk,
    nit: PALETTE.sigilNit,
    question: PALETTE.sigilQuestion,
    core: megacave ? '#34D399' : PALETTE.coreGlow,
    neutral: '#94A3B8',
    chalk: megacave ? PALETTE.megacaveParchment : PALETTE.ponytailChalk,
    crimson: '#FB7185',
  };

  return {
    roles,
    roleCore: {
      ponytail: '#E0F9FF',
      caveman: '#FEF3C7',
      megacave: '#D1FAE5',
      emerald: '#D1FAE5',
      gold: '#FEF9C3',
      bug: '#FEE2E2',
      risk: '#FEF3C7',
      nit: '#DBEAFE',
      question: '#F3E8FF',
      core: '#ECFEFF',
      neutral: '#E2E8F0',
      chalk: '#FFFFFF',
      crimson: '#FFE4E6',
    },
    roleHalo: {
      ponytail: '#082026',
      caveman: '#261404',
      megacave: '#061D16',
      emerald: '#062018',
      gold: '#261B04',
      bug: '#280707',
      risk: '#261803',
      nit: '#081833',
      question: '#1E0830',
      core: '#082026',
      neutral: '#0F141C',
      chalk: '#111318',
      crimson: '#2A0814',
    },
    sigils: {
      bug: PALETTE.sigilBug,
      risk: PALETTE.sigilRisk,
      nit: PALETTE.sigilNit,
      question: PALETTE.sigilQuestion,
      none: '#94A3B8',
    },
  };
}

export function resolvePalette(
  biome: BiomeId,
  settings: RenderSettings,
  megacaveActive: boolean,
): ResolvedPalette {
  const megacave = Boolean(settings.megacaveSkin || megacaveActive);
  const colorblind = Boolean(settings.colorblindMode);
  const base = buildBaseRoles(colorblind, megacave);

  const variantKey: BiomeVariantKey = megacave
    ? (`megacave_${biome}` as BiomeVariantKey)
    : biome;

  if (megacave) {
    // Classical sumi-e ink & jade parchment drafting table — warm dark stone floor
    // so luminous jade, parchment, and danger bullets retain razor readability.
    const biomeTint = biome === 'node_modules_abyss'
      ? '#0f1c18'
      : biome === 'ai_slop_singularity'
        ? '#1d151b'
        : '#181410';
    const biomeCenter = biome === 'node_modules_abyss'
      ? '#162922'
      : biome === 'ai_slop_singularity'
        ? '#291d25'
        : '#231d15';
    return {
      variantKey,
      biome,
      megacave: true,
      colorblind,
      voidBg: '#0c0a08',
      arenaBg: biomeTint,
      arenaBgCenter: biomeCenter,
      gutterBg: '#120f0b',
      gutterBorder: '#5b4e38',
      gutterText: '#9c8b6d',
      gutterAccent: '#10B981',
      gridMinor: 'rgba(254, 243, 199, 0.045)',
      gridMajor: 'rgba(214, 190, 140, 0.11)',
      tracePrimary: 'rgba(16, 185, 129, 0.22)',
      traceSecondary: 'rgba(254, 243, 199, 0.12)',
      padFill: 'rgba(16, 185, 129, 0.28)',
      headerText: 'rgba(254, 243, 199, 0.42)',
      wallOuter: '#14110c',
      wallInner: '#3e3528',
      wallGlow: '#10B981',
      wallCorner: '#FEF3C7',
      biomeAccent: '#10B981',
      biomeSecondary: '#FEF3C7',
      ambientLightColor: '#10B981',
      ambientLightAlpha: 0.12,
      bloomTint: [0.85, 1.0, 0.88],
      vignetteColor: [0.07, 0.05, 0.03],
      vignetteStrength: 0.56,
      scanlineAlpha: 0.035,
      haloColor: colorblind ? '#040506' : '#0f0c08',
      haloWidthBonus: colorblind ? 1.8 : 0.4,
      diffPlus: colorblind ? '#2DD4BF' : '#34D399',
      diffMinus: colorblind ? '#FF4F2B' : '#F87171',
      decalInk: '#18181B',
      decalParchment: '#FEF3C7',
      ...base,
    };
  }

  switch (biome) {
    case 'node_modules_abyss':
      return {
        variantKey,
        biome,
        megacave: false,
        colorblind,
        voidBg: '#040b0d',
        arenaBg: '#071418',
        arenaBgCenter: '#0d2329',
        gutterBg: '#050e11',
        gutterBorder: '#163f45',
        gutterText: '#3f767b',
        gutterAccent: '#10B981',
        gridMinor: 'rgba(45, 212, 191, 0.05)',
        gridMajor: 'rgba(16, 185, 129, 0.12)',
        tracePrimary: 'rgba(16, 185, 129, 0.24)',
        traceSecondary: 'rgba(45, 212, 191, 0.14)',
        padFill: 'rgba(52, 211, 153, 0.30)',
        headerText: 'rgba(110, 231, 183, 0.38)',
        wallOuter: '#061013',
        wallInner: '#134e4a',
        wallGlow: '#2dd4bf',
        wallCorner: '#34d399',
        biomeAccent: '#10B981',
        biomeSecondary: '#2DD4BF',
        ambientLightColor: '#0d9488',
        ambientLightAlpha: 0.12,
        bloomTint: [0.75, 1.0, 0.94],
        vignetteColor: [0.01, 0.05, 0.06],
        vignetteStrength: 0.58,
        scanlineAlpha: 0.05,
        haloColor: colorblind ? '#030507' : '#050d0f',
        haloWidthBonus: colorblind ? 1.8 : 0.2,
        diffPlus: colorblind ? '#2DD4BF' : '#34D399',
        diffMinus: colorblind ? '#FF4F2B' : '#FB7185',
        decalInk: '#062018',
        decalParchment: '#ccfbf1',
        ...base,
      };

    case 'ai_slop_singularity':
      return {
        variantKey,
        biome,
        megacave: false,
        colorblind,
        voidBg: '#0b0610',
        arenaBg: '#160b21',
        arenaBgCenter: '#251133',
        gutterBg: '#100818',
        gutterBorder: '#4c2459',
        gutterText: '#8c5d99',
        gutterAccent: '#F472B6',
        gridMinor: 'rgba(244, 114, 182, 0.055)',
        gridMajor: 'rgba(251, 191, 36, 0.11)',
        tracePrimary: 'rgba(244, 114, 182, 0.24)',
        traceSecondary: 'rgba(251, 191, 36, 0.16)',
        padFill: 'rgba(251, 113, 133, 0.30)',
        headerText: 'rgba(251, 207, 232, 0.38)',
        wallOuter: '#0e0716',
        wallInner: '#5b2358',
        wallGlow: '#f472b6',
        wallCorner: '#fbbf24',
        biomeAccent: '#F472B6',
        biomeSecondary: '#FBBF24',
        ambientLightColor: '#a855f7',
        ambientLightAlpha: 0.14,
        bloomTint: [1.0, 0.78, 0.96],
        vignetteColor: [0.06, 0.02, 0.08],
        vignetteStrength: 0.6,
        scanlineAlpha: 0.055,
        haloColor: colorblind ? '#040307' : '#0b0510',
        haloWidthBonus: colorblind ? 1.8 : 0.2,
        diffPlus: colorblind ? '#2DD4BF' : '#34D399',
        diffMinus: colorblind ? '#FF4F2B' : '#FB7185',
        decalInk: '#1f0b2c',
        decalParchment: '#fce7f3',
        ...base,
      };

    case 'legacy_monolith':
    default:
      return {
        variantKey,
        biome: 'legacy_monolith',
        megacave: false,
        colorblind,
        voidBg: '#090b0f',
        arenaBg: '#11151d',
        arenaBgCenter: '#181f2b',
        gutterBg: '#0b0e14',
        gutterBorder: '#2a3342',
        gutterText: '#556275',
        gutterAccent: '#F0A63C',
        gridMinor: 'rgba(148, 163, 184, 0.048)',
        gridMajor: 'rgba(240, 166, 60, 0.095)',
        tracePrimary: 'rgba(240, 166, 60, 0.20)',
        traceSecondary: 'rgba(103, 232, 249, 0.13)',
        padFill: 'rgba(240, 166, 60, 0.28)',
        headerText: 'rgba(226, 232, 240, 0.34)',
        wallOuter: '#0b0d12',
        wallInner: '#2e3848',
        wallGlow: '#f0a63c',
        wallCorner: '#67e8f9',
        biomeAccent: '#F0A63C',
        biomeSecondary: '#67E8F9',
        ambientLightColor: '#d97706',
        ambientLightAlpha: 0.08,
        bloomTint: [1.0, 0.92, 0.80],
        vignetteColor: [0.03, 0.04, 0.06],
        vignetteStrength: 0.54,
        scanlineAlpha: 0.042,
        haloColor: colorblind ? '#030406' : '#080a0e',
        haloWidthBonus: colorblind ? 1.8 : 0.2,
        diffPlus: colorblind ? '#2DD4BF' : '#34D399',
        diffMinus: colorblind ? '#FF4F2B' : '#F87171',
        decalInk: '#0f131a',
        decalParchment: '#f1f5f9',
        ...base,
      };
  }
}

export function getRoleColor(pal: ResolvedPalette, role: ColorRole): string {
  return pal.roles[role] ?? pal.roles.neutral;
}

export function getRoleCore(pal: ResolvedPalette, role: ColorRole): string {
  return pal.roleCore[role] ?? '#FFFFFF';
}

export function getRoleHalo(pal: ResolvedPalette, role: ColorRole): string {
  return pal.roleHalo[role] ?? pal.haloColor;
}

export function getSigilColor(pal: ResolvedPalette, sigil: SeveritySigil): string {
  return pal.sigils[sigil] ?? pal.sigils.none;
}
