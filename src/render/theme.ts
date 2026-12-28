export interface Tone {
  /** Outline and text. */
  line: string;
  /** Background of a box. */
  fill: string;
  /** Background of a group. */
  tint: string;
}

export interface Theme {
  background: string;
  text: string;
  muted: string;
  connector: string;
  neutral: Tone;
  tones: Record<PaletteName, Tone>;
}

export type PaletteName = 'slate' | 'blue' | 'teal' | 'green' | 'amber' | 'red' | 'pink' | 'purple';
export type ThemeName = 'light' | 'dark';

const tone = (line: string, fill: string, tint: string): Tone => ({ line, fill, tint });

export const THEMES: Record<ThemeName, Theme> = {
  light: {
    background: '#ffffff',
    text: '#1f2937',
    muted: '#5b6675',
    connector: '#5a6472',
    neutral: tone('#6b7787', '#ffffff', '#f8f9fb'),
    tones: {
      slate: tone('#475569', '#eef1f5', '#f5f7f9'),
      blue: tone('#2454a6', '#e2ebfa', '#f3f7fd'),
      teal: tone('#0f6e72', '#d9f0f0', '#f0f9f9'),
      green: tone('#2d6a4a', '#ddf0e4', '#f2f9f4'),
      amber: tone('#8a5300', '#fcebc8', '#fef8eb'),
      red: tone('#a62b2b', '#fbe0de', '#fef4f3'),
      pink: tone('#a02a6b', '#fae0ed', '#fdf4f8'),
      purple: tone('#5d3a9b', '#eae1f8', '#f7f4fc'),
    },
  },
  dark: {
    background: '#12161c',
    text: '#e8ecf1',
    muted: '#a3aebc',
    connector: '#9aa6b5',
    neutral: tone('#8492a4', '#1d232c', '#171c23'),
    tones: {
      slate: tone('#a9b6c6', '#29313c', '#1a2028'),
      blue: tone('#8fb6f5', '#1d304d', '#151e2d'),
      teal: tone('#74cfd1', '#15383b', '#132225'),
      green: tone('#83cfa0', '#1a3a28', '#14231b'),
      amber: tone('#f0bd62', '#422f10', '#251e12'),
      red: tone('#f39a93', '#471f1f', '#271717'),
      pink: tone('#ee99c4', '#431d32', '#261620'),
      purple: tone('#bfa4f0', '#302050', '#1d172a'),
    },
  },
};

const HEX = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

/** Only palette names and hex colours are allowed, so a diagram file cannot inject markup. */
export function isColor(color: string): boolean {
  return Object.hasOwn(THEMES.light.tones, color) || HEX.test(color);
}

export function toneFor(theme: Theme, color: string | undefined): Tone {
  if (color === undefined || !isColor(color)) return theme.neutral;
  if (Object.hasOwn(theme.tones, color)) return theme.tones[color as PaletteName];
  return { line: color, fill: theme.neutral.fill, tint: theme.neutral.tint };
}
