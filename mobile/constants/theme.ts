import { MD3LightTheme, type MD3Theme } from 'react-native-paper';

/**
 * Fieldly — Warm Amber & Charcoal design tokens.
 * Rugged industrial / logistics palette tuned for high contrast outdoors.
 */
export const fieldlyColors = {
  // Brand — Warm Industrial Amber
  primary: '#D97706',
  primaryBright: '#F59E0B',
  primaryDark: '#B45309',
  primaryContainer: '#FEF3C7',
  onPrimary: '#FFFFFF',
  onPrimaryDark: '#18181B',
  onPrimaryContainer: '#78350F',

  // Structural — Rich Charcoal
  charcoal: '#18181B',
  charcoalElevated: '#27272A',
  charcoalMuted: '#3F3F46',
  charcoalBorder: '#3F3F46',
  onCharcoal: '#FAFAF9',
  onCharcoalMuted: '#A8A29E',

  // Warm Stone Neutrals
  secondary: '#292524',
  background: '#F5F5F4',
  surface: '#FFFFFF',
  surfaceVariant: '#EFECE8',
  border: '#E7E5E4',
  borderStrong: '#D6D3D1',
  text: '#1C1917',
  textMuted: '#57534E',
  textSubtle: '#78716C',

  // Semantic Status
  success: '#15803D',
  successBg: '#DCFCE7',
  successBorder: '#86EFAC',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  warningBorder: '#FCD34D',
  error: '#B91C1C',
  errorBg: '#FEE2E2',
  errorBorder: '#FCA5A5',
} as const;

export const fieldlyPaperTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: 12,
  colors: {
    ...MD3LightTheme.colors,
    primary: fieldlyColors.primary,
    onPrimary: fieldlyColors.onPrimary,
    primaryContainer: fieldlyColors.primaryContainer,
    onPrimaryContainer: fieldlyColors.onPrimaryContainer,
    secondary: fieldlyColors.charcoal,
    onSecondary: fieldlyColors.onCharcoal,
    background: fieldlyColors.background,
    surface: fieldlyColors.surface,
    surfaceVariant: fieldlyColors.surfaceVariant,
    outline: fieldlyColors.borderStrong,
    onSurface: fieldlyColors.text,
    onSurfaceVariant: fieldlyColors.textMuted,
    error: fieldlyColors.error,
    errorContainer: fieldlyColors.errorBg,
  },
};
