import { MD3LightTheme, type MD3Theme } from 'react-native-paper';

/**
 * Fieldly high-contrast light theme designed for outdoor field readability.
 */
export const fieldlyColors = {
  primary: '#0F766E',
  primaryContainer: '#CCFBF1',
  onPrimary: '#FFFFFF',
  onPrimaryContainer: '#115E59',
  secondary: '#334155',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceVariant: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#475569',
  textSubtle: '#64748B',
  success: '#15803D',
  successBg: '#DCFCE7',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  error: '#B91C1C',
  errorBg: '#FEE2E2',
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
    secondary: fieldlyColors.secondary,
    background: fieldlyColors.background,
    surface: fieldlyColors.surface,
    surfaceVariant: fieldlyColors.surfaceVariant,
    outline: fieldlyColors.border,
    onSurface: fieldlyColors.text,
    onSurfaceVariant: fieldlyColors.textMuted,
    error: fieldlyColors.error,
    errorContainer: fieldlyColors.errorBg,
  },
};
