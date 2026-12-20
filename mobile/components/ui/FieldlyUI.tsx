import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { formatMeters } from '@/utils/format';

/**
 * Subtle fade + upward slide wrapper for crisp screen/card entrances.
 */
export function FadeSlideIn({
  delay = 0,
  style,
  children,
}: {
  delay?: number;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(10));

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        delay,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Compact semantic status pill used across customer, visit, and admin cards.
 */
export function StatusPill({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'amber' | 'success' | 'danger' | 'charcoal' | 'neutral';
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const palette = {
    amber: { bg: fieldlyColors.primaryContainer, fg: fieldlyColors.onPrimaryContainer },
    success: { bg: fieldlyColors.successBg, fg: fieldlyColors.success },
    danger: { bg: fieldlyColors.errorBg, fg: fieldlyColors.error },
    charcoal: { bg: fieldlyColors.charcoal, fg: fieldlyColors.primaryBright },
    neutral: { bg: fieldlyColors.surfaceVariant, fg: fieldlyColors.textMuted },
  }[tone];

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {icon ? <MaterialCommunityIcons name={icon} size={12} color={palette.fg} /> : null}
      <Text variant="labelSmall" style={[styles.pillText, { color: palette.fg }]}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Visual distance-to-premises gauge used on the Punch IN screen.
 * Shows animated progress relative to the allowed geofence radius.
 */
export function DistanceMeter({
  distanceMeters,
  allowedRadiusMeters,
  accuracyMeters,
  maxAccuracyMeters,
}: {
  distanceMeters: number;
  allowedRadiusMeters: number;
  accuracyMeters: number;
  maxAccuracyMeters: number;
}) {
  const withinRange = distanceMeters <= allowedRadiusMeters;
  const accuracyOk = accuracyMeters <= maxAccuracyMeters;
  // Scale bar so 100% equals 2x allowed radius (50% mark is the exact fence line).
  const targetRatio = Math.min(1, Math.max(0.04, distanceMeters / (allowedRadiusMeters * 2)));

  const [fillWidth] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const anim = Animated.timing(fillWidth, {
      toValue: targetRatio,
      duration: 380,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [fillWidth, targetRatio]);

  const widthInterpolated = fillWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const barColor = withinRange ? fieldlyColors.success : fieldlyColors.error;

  return (
    <View style={styles.meterWrap}>
      <View style={styles.meterTopRow}>
        <View>
          <Text variant="labelSmall" style={styles.meterLabel}>
            DISTANCE TO PREMISES
          </Text>
          <Text variant="headlineSmall" style={[styles.meterValue, { color: barColor }]}>
            {formatMeters(distanceMeters)}
          </Text>
        </View>
        <StatusPill
          label={withinRange ? 'INSIDE RANGE' : 'OUTSIDE RANGE'}
          tone={withinRange ? 'success' : 'danger'}
          icon={withinRange ? 'check-circle-outline' : 'alert-circle-outline'}
        />
      </View>

      <View style={styles.track}>
        <Animated.View
          style={[styles.trackFill, { width: widthInterpolated, backgroundColor: barColor }]}
        />
        <View style={styles.fenceMarker} />
      </View>
      <View style={styles.trackLabels}>
        <Text variant="labelSmall" style={styles.trackLabelText}>
          0 m
        </Text>
        <Text variant="labelSmall" style={styles.fenceLabelText}>
          Premises Boundary
        </Text>
        <Text variant="labelSmall" style={styles.trackLabelText}>
          {withinRange ? 'Clear' : 'Too Far'}
        </Text>
      </View>

      <View
        style={[
          styles.accuracyRow,
          { backgroundColor: accuracyOk ? fieldlyColors.successBg : fieldlyColors.warningBg },
        ]}
      >
        <MaterialCommunityIcons
          name={accuracyOk ? 'crosshairs-gps' : 'signal-cellular-outline'}
          size={16}
          color={accuracyOk ? fieldlyColors.success : fieldlyColors.warning}
        />
        <Text
          variant="bodySmall"
          style={[
            styles.accuracyText,
            { color: accuracyOk ? fieldlyColors.success : fieldlyColors.warning },
          ]}
        >
          GPS accuracy ±{formatMeters(accuracyMeters)}{' '}
          {accuracyOk
            ? `(clear, ≤ ${formatMeters(maxAccuracyMeters)})`
            : `(weak, need ≤ ${formatMeters(maxAccuracyMeters)})`}
        </Text>
      </View>
    </View>
  );
}

export type FieldlyAlertTone = 'amber' | 'success' | 'danger';

/**
 * Branded Warm Amber & Charcoal popup alert dialog (replaces plain OS Alert).
 */
export function FieldlyAlert({
  visible,
  tone = 'amber',
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel,
  onCancel,
  onClose,
}: {
  visible: boolean;
  tone?: FieldlyAlertTone;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  onClose: () => void;
}) {
  const config = {
    amber: {
      icon: 'map-marker-alert-outline' as const,
      bg: '#27231C',
      border: 'rgba(245, 158, 11, 0.5)',
      iconColor: fieldlyColors.primaryBright,
      buttonBg: fieldlyColors.primaryBright,
      buttonFg: fieldlyColors.onPrimaryDark,
    },
    success: {
      icon: 'check-decagram' as const,
      bg: '#0D2A1A',
      border: 'rgba(34, 197, 94, 0.5)',
      iconColor: '#4ADE80',
      buttonBg: '#22C55E',
      buttonFg: '#052E16',
    },
    danger: {
      icon: 'alert-circle-outline' as const,
      bg: '#2E1111',
      border: 'rgba(239, 68, 68, 0.5)',
      iconColor: '#F87171',
      buttonBg: fieldlyColors.primaryBright,
      buttonFg: fieldlyColors.onPrimaryDark,
    },
  }[tone];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel ?? onClose}>
      <Pressable style={styles.alertBackdrop} onPress={onCancel ?? onClose}>
        <Pressable style={styles.alertCard} onPress={(e) => e.stopPropagation()}>
          <View
            style={[
              styles.alertIconWrap,
              { backgroundColor: config.bg, borderColor: config.border },
            ]}
          >
            <MaterialCommunityIcons name={config.icon} size={30} color={config.iconColor} />
          </View>

          <Text variant="titleLarge" style={styles.alertTitle}>
            {title}
          </Text>
          <Text variant="bodyMedium" style={styles.alertMessage}>
            {message}
          </Text>

          <View style={styles.alertActionsRow}>
            {cancelLabel && onCancel ? (
              <Pressable
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.alertCancelButton,
                  pressed && styles.alertButtonPressed,
                ]}
              >
                <Text variant="labelLarge" style={styles.alertCancelText}>
                  {cancelLabel}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.alertButton,
                cancelLabel && onCancel ? styles.alertButtonFlex : null,
                { backgroundColor: config.buttonBg },
                pressed && styles.alertButtonPressed,
              ]}
            >
              <Text
                variant="labelLarge"
                style={[styles.alertButtonText, { color: config.buttonFg }]}
              >
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pillText: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  meterWrap: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  meterTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  meterLabel: {
    color: fieldlyColors.textSubtle,
    letterSpacing: 0.6,
    fontWeight: '700',
  },
  meterValue: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  track: {
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E7E5E4',
    overflow: 'hidden',
    position: 'relative',
  },
  trackFill: {
    height: '100%',
    borderRadius: 6,
  },
  fenceMarker: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 2.5,
    backgroundColor: fieldlyColors.charcoal,
  },
  trackLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
  },
  trackLabelText: {
    color: fieldlyColors.textSubtle,
    fontVariant: ['tabular-nums'],
  },
  fenceLabelText: {
    color: fieldlyColors.charcoal,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  accuracyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  accuracyText: {
    flex: 1,
    fontWeight: '600',
  },
  alertBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  alertCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#1F1F23',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#323238',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
    elevation: 16,
  },
  alertIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  alertTitle: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '800',
    textAlign: 'center',
  },
  alertMessage: {
    color: '#D6D3D1',
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 22,
  },
  alertActionsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  alertButton: {
    width: '100%',
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertButtonFlex: {
    width: undefined,
    flex: 1,
  },
  alertCancelButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2C2C32',
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  alertCancelText: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  alertButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
  },
  alertButtonText: {
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
