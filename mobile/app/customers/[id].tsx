import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FadeSlideIn, FieldlyAlert, StatusPill, type FieldlyAlertTone } from '@/components/ui';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  createIdempotencyKey,
  fetchAppSettings,
  fetchTodayVisits,
  submitPunchIn,
} from '@/services/attendance';
import { fetchCustomerById, fetchTodayRevisitAllowed } from '@/services/customers';
import { captureCurrentLocation } from '@/services/location';
import type { AppSettingsRecord, CustomerRecord } from '@/types';
import { formatDateTime, formatMeters } from '@/utils/format';

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;

  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [settings, setSettings] = useState<AppSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [punching, setPunching] = useState(false);
  const navigateAfterSuccessRef = useRef(false);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    tone: FieldlyAlertTone;
    title: string;
    message: string;
  }>({ visible: false, tone: 'amber', title: '', message: '' });

  const showAlert = (tone: FieldlyAlertTone, title: string, message: string) => {
    setAlertState({ visible: true, tone, title, message });
  };

  const idempotencyKeyRef = useRef<string | null>(null);
  const timeZone = profile?.timezone ?? settings?.default_timezone;

  useEffect(() => {
    let active = true;

    async function load() {
      if (!id) {
        if (active) {
          setLoadError('Missing customer ID.');
          setLoading(false);
        }
        return;
      }

      try {
        const [customerData, appSettings] = await Promise.all([
          fetchCustomerById(id),
          fetchAppSettings(),
        ]);
        if (!active) return;

        if (!customerData || !customerData.is_active) {
          setLoadError('This customer is inactive or no longer available.');
          setCustomer(null);
        } else {
          setCustomer(customerData);
          setLoadError(null);
        }
        setSettings(appSettings);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load customer.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleOpenDirections() {
    if (!customer) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${customer.latitude},${customer.longitude}`;
    try {
      await Linking.openURL(url);
    } catch {
      showAlert('danger', 'Unable to Open Maps', 'Please check that a maps app is installed.');
    }
  }

  async function handlePunchIn() {
    if (!customer || punching) return;

    setPunching(true);

    try {
      // Block duplicate same-day punches unless admin granted a one-time Allow Re-visit.
      if (userId) {
        const [todayVisits, allowRevisit] = await Promise.all([
          fetchTodayVisits(userId, timeZone),
          fetchTodayRevisitAllowed(userId, customer.id, timeZone),
        ]);
        const alreadyVisitedToday = todayVisits.some((v) => v.visit.customer_id === customer.id);

        if (alreadyVisitedToday && !allowRevisit) {
          showAlert(
            'amber',
            'Already Punched IN',
            `You have already punched in at ${customer.name} today.`,
          );
          return;
        }
      }

      const reading = await captureCurrentLocation();

      const maxAccuracy = settings?.max_gps_accuracy_meters ?? 20;
      if (reading.accuracyMeters > maxAccuracy) {
        showAlert(
          'amber',
          'Weak GPS Signal',
          `GPS accuracy is ${formatMeters(reading.accuracyMeters)} (required: within ${formatMeters(maxAccuracy)}). Move to a clearer spot and try again.`,
        );
        return;
      }

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = createIdempotencyKey();
      }

      const result = await submitPunchIn({
        customerId: customer.id,
        idempotencyKey: idempotencyKeyRef.current,
        location: reading,
      });

      if (!result.success) {
        idempotencyKeyRef.current = null;
        if (result.code === 'ALREADY_VISITED_TODAY') {
          showAlert('amber', 'Already Punched IN', result.message);
          return;
        }
        if (result.code === 'OUTSIDE_GEOFENCE') {
          const distanceText =
            typeof result.distance_meters === 'number'
              ? result.distance_meters >= 1000
                ? `${Math.round(result.distance_meters / 1000)}km`
                : `${Math.round(result.distance_meters)}m`
              : null;
          showAlert(
            'amber',
            'Outside Premises',
            distanceText
              ? `You are ${distanceText} away from ${customer.name}. Please move closer to punch in.`
              : `You are away from ${customer.name}. Please move closer to punch in.`,
          );
          return;
        }
        showAlert(
          result.code === 'GPS_ACCURACY_TOO_LOW' ? 'amber' : 'danger',
          result.code === 'GPS_ACCURACY_TOO_LOW' ? 'Weak GPS Signal' : 'Punch IN Blocked',
          result.message,
        );
        return;
      }

      idempotencyKeyRef.current = null;
      navigateAfterSuccessRef.current = true;

      showAlert(
        'success',
        result.duplicate ? 'Already Recorded' : 'Punch IN Verified',
        formatDateTime(result.server_timestamp, timeZone),
      );
    } catch (err) {
      showAlert(
        'danger',
        'Punch IN Failed',
        err instanceof Error ? err.message : 'Unable to punch in. Please try again.',
      );
    } finally {
      setPunching(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  if (loadError || !customer) {
    return (
      <View style={styles.centered}>
        <MaterialCommunityIcons name="alert-circle-outline" size={44} color={fieldlyColors.error} />
        <Text variant="titleMedium" style={styles.errorTitle}>
          {loadError ?? 'Customer not found'}
        </Text>
        <Button mode="outlined" onPress={() => router.back()} style={styles.backButton}>
          Back
        </Button>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Charcoal Header matching Dashboard */}
      <View style={styles.heroHeader}>
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons
                name="store-marker"
                size={22}
                color={fieldlyColors.primaryBright}
              />
            </View>
            <View style={styles.heroRightActions}>
              {customer.code ? <StatusPill label={`#${customer.code}`} tone="charcoal" /> : null}
              <Pressable
                onPress={() => void handleOpenDirections()}
                hitSlop={8}
                accessibilityLabel="Open directions in Google Maps"
                style={({ pressed }) => [
                  styles.roundLocationBtn,
                  pressed && styles.roundLocationBtnPressed,
                ]}
              >
                <MaterialCommunityIcons
                  name="map-marker-outline"
                  size={20}
                  color={fieldlyColors.primaryBright}
                />
              </Pressable>
            </View>
          </View>

          <Text variant="headlineSmall" style={styles.customerName} numberOfLines={2}>
            {customer.name}
          </Text>

          <View style={styles.heroInfoRow}>
            <MaterialCommunityIcons
              name="map-marker-outline"
              size={16}
              color={fieldlyColors.onCharcoalMuted}
            />
            <Text variant="bodySmall" style={styles.heroAddress} numberOfLines={2}>
              {customer.address?.trim() || 'No address description added'}
            </Text>
          </View>
        </View>
      </View>

      {/* Rounded Content Sheet matching Dashboard */}
      <View style={styles.sheetContainer}>
        <ScrollView
          contentContainerStyle={styles.sheetContent}
          showsVerticalScrollIndicator={false}
        >
          <FadeSlideIn style={styles.fullPunchWrap}>
            <Pressable
              disabled={punching}
              onPress={() => void handlePunchIn()}
              accessibilityLabel="Punch IN at this location"
              style={({ pressed }) => [
                styles.fullPunchBtn,
                pressed && styles.punchSquarePressed,
                punching && styles.punchSquareBusy,
              ]}
            >
              {punching ? (
                <>
                  <ActivityIndicator size="large" color={fieldlyColors.onPrimaryDark} />
                  <Text variant="titleMedium" style={styles.punchSquareSub}>
                    Verifying...
                  </Text>
                </>
              ) : (
                <>
                  <View style={styles.punchIconBadge}>
                    <MaterialCommunityIcons
                      name="map-marker-check"
                      size={44}
                      color={fieldlyColors.primaryBright}
                    />
                  </View>
                  <Text variant="headlineMedium" style={styles.punchSquareTitle}>
                    Punch IN
                  </Text>
                  <Text variant="bodyMedium" style={styles.punchSquareHint}>
                    Tap to verify location
                  </Text>
                </>
              )}
            </Pressable>
          </FadeSlideIn>
        </ScrollView>
      </View>

      <FieldlyAlert
        visible={alertState.visible}
        tone={alertState.tone}
        title={alertState.title}
        message={alertState.message}
        onClose={() => {
          setAlertState((prev) => ({ ...prev, visible: false }));
          if (navigateAfterSuccessRef.current) {
            navigateAfterSuccessRef.current = false;
            router.replace('/(tabs)');
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: fieldlyColors.charcoal,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: fieldlyColors.background,
    gap: 12,
  },
  errorTitle: {
    textAlign: 'center',
    color: fieldlyColors.text,
  },
  backButton: {
    marginTop: 4,
  },
  heroHeader: {
    backgroundColor: fieldlyColors.charcoal,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 18,
  },
  heroCard: {
    backgroundColor: '#232327',
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#323238',
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#27231C',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roundLocationBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLocationBtnPressed: {
    opacity: 0.72,
  },
  customerName: {
    fontWeight: '800',
    color: fieldlyColors.onCharcoal,
    marginTop: 2,
  },
  heroInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  heroAddress: {
    flex: 1,
    color: '#D6D3D1',
  },
  sheetContainer: {
    flex: 1,
    backgroundColor: fieldlyColors.primaryBright,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  sheetContent: {
    flexGrow: 1,
  },
  fullPunchWrap: {
    flex: 1,
  },
  fullBackBtn: {
    flex: 1,
    minHeight: 320,
    width: '100%',
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  backBtnTitle: {
    color: '#052E16',
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  backBtnHint: {
    color: '#052E16',
    fontWeight: '600',
    opacity: 0.8,
    fontVariant: ['tabular-nums'],
  },
  fullPunchBtn: {
    flex: 1,
    minHeight: 320,
    width: '100%',
    backgroundColor: fieldlyColors.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  punchSquarePressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  punchSquareBusy: {
    opacity: 0.86,
  },
  punchIconBadge: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: fieldlyColors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  punchSquareTitle: {
    color: fieldlyColors.onPrimaryDark,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  punchSquareSub: {
    color: fieldlyColors.onPrimaryDark,
    fontWeight: '700',
    marginTop: 4,
  },
  punchSquareHint: {
    color: '#451A03',
    fontWeight: '600',
    opacity: 0.8,
  },
  feedbackWrap: {
    width: '100%',
  },
  warningCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: fieldlyColors.errorBg,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
  },
  warningText: {
    flex: 1,
    color: fieldlyColors.error,
    fontWeight: '600',
  },
  successCard: {
    backgroundColor: fieldlyColors.charcoal,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#323238',
    gap: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
  },
  successIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#0D2A1A',
    borderWidth: 1.5,
    borderColor: 'rgba(34, 197, 94, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  successTitle: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '800',
    textAlign: 'center',
  },
  receiptBox: {
    width: '100%',
    backgroundColor: '#232327',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#323238',
  },
  receiptLabel: {
    color: fieldlyColors.onCharcoalMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
    fontSize: 10,
  },
  receiptValue: {
    color: '#4ADE80',
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  doneButton: {
    width: '100%',
    borderRadius: 999,
    marginTop: 4,
  },
  doneButtonContent: {
    paddingVertical: 5,
  },
  doneButtonLabel: {
    fontWeight: '800',
  },
});
