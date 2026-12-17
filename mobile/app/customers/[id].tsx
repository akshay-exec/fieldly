import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Button, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { createIdempotencyKey, fetchAppSettings, submitPunchIn } from '@/services/attendance';
import { fetchCustomerById } from '@/services/customers';
import { captureCurrentLocation, type CapturedGpsReading } from '@/services/location';
import type { AppSettingsRecord, CustomerRecord, PunchInSuccessResult } from '@/types';
import { formatDateTime, formatMeters, formatPlaceLabel } from '@/utils/format';
import { estimateDistanceMeters } from '@/utils/geo';

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useAuth();

  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [settings, setSettings] = useState<AppSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [gpsReading, setGpsReading] = useState<CapturedGpsReading | null>(null);
  const [previewDistance, setPreviewDistance] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<'gps' | 'punch' | null>(null);

  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [punchSuccess, setPunchSuccess] = useState<PunchInSuccessResult | null>(null);

  // Kept stable across retries of the same punch attempt to prevent duplicates.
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

  async function handleCheckLocation(): Promise<CapturedGpsReading | null> {
    if (!customer) return null;

    setWarningMessage(null);
    setBusyAction('gps');
    try {
      const reading = await captureCurrentLocation();
      setGpsReading(reading);
      const distance = estimateDistanceMeters(
        reading.latitude,
        reading.longitude,
        customer.latitude,
        customer.longitude,
      );
      setPreviewDistance(distance);
      return reading;
    } catch (err) {
      setWarningMessage(err instanceof Error ? err.message : 'Unable to read GPS location.');
      return null;
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePunchIn() {
    if (!customer || busyAction !== null) return;

    setWarningMessage(null);
    setBusyAction('punch');

    try {
      // Always capture a fresh one-shot foreground GPS reading on Punch IN.
      const reading = await captureCurrentLocation();
      setGpsReading(reading);

      const estimated = estimateDistanceMeters(
        reading.latitude,
        reading.longitude,
        customer.latitude,
        customer.longitude,
      );
      setPreviewDistance(estimated);

      // Client-side pre-warning (server remains authoritative via PostGIS).
      const maxAccuracy = settings?.max_gps_accuracy_meters ?? 20;
      if (reading.accuracyMeters > maxAccuracy) {
        setWarningMessage(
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
        // Generate a fresh key for the next distinct attempt after a policy rejection.
        idempotencyKeyRef.current = null;
        setWarningMessage(result.message);
        return;
      }

      idempotencyKeyRef.current = null;
      setPunchSuccess(result);
    } catch (err) {
      // Keep the same idempotencyKeyRef on network/unknown failures so retry is safe.
      setWarningMessage(err instanceof Error ? err.message : 'Punch IN failed. Please try again.');
    } finally {
      setBusyAction(null);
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
          Back to Customers
        </Button>
      </View>
    );
  }

  const maxAccuracy = settings?.max_gps_accuracy_meters ?? 20;
  const accuracyOk = gpsReading ? gpsReading.accuracyMeters <= maxAccuracy : null;
  const withinRangePreview =
    previewDistance != null ? previewDistance <= customer.geofence_radius_meters : null;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Surface style={styles.card} elevation={0}>
        <Text variant="headlineSmall" style={styles.customerName}>
          {customer.name}
        </Text>
        {customer.code ? (
          <Text variant="labelMedium" style={styles.customerCode}>
            Customer Code: {customer.code}
          </Text>
        ) : null}

        <View style={styles.infoRow}>
          <MaterialCommunityIcons
            name="map-marker-outline"
            size={20}
            color={fieldlyColors.primary}
          />
          <Text variant="bodyMedium" style={styles.infoText}>
            {customer.address?.trim() || 'No address description added'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <MaterialCommunityIcons
            name="crosshairs-gps"
            size={20}
            color={fieldlyColors.textSubtle}
          />
          <Text variant="bodySmall" style={styles.coordText}>
            {customer.latitude.toFixed(6)}, {customer.longitude.toFixed(6)}
          </Text>
        </View>

        <View style={styles.ruleStrip}>
          <View style={styles.ruleItem}>
            <Text variant="labelSmall" style={styles.ruleLabel}>
              Allowed Distance
            </Text>
            <Text variant="titleSmall" style={styles.ruleValue}>
              {formatMeters(customer.geofence_radius_meters)}
            </Text>
          </View>
          <View style={styles.ruleDivider} />
          <View style={styles.ruleItem}>
            <Text variant="labelSmall" style={styles.ruleLabel}>
              Required GPS Accuracy
            </Text>
            <Text variant="titleSmall" style={styles.ruleValue}>
              ≤ {formatMeters(maxAccuracy)}
            </Text>
          </View>
        </View>
      </Surface>

      {punchSuccess ? (
        <Surface style={styles.successCard} elevation={0}>
          <View style={styles.successHeader}>
            <MaterialCommunityIcons name="check-circle" size={28} color={fieldlyColors.success} />
            <Text variant="titleLarge" style={styles.successTitle}>
              {punchSuccess.duplicate ? 'Already Recorded' : 'Punch IN Recorded'}
            </Text>
          </View>

          <Text variant="bodyMedium" style={styles.successDetail}>
            <Text style={styles.boldLabel}>Place: </Text>
            {punchSuccess.place_label ?? formatPlaceLabel(customer.name, customer.address)}
          </Text>
          <Text variant="bodyMedium" style={styles.successDetail}>
            <Text style={styles.boldLabel}>Date & Time: </Text>
            {formatDateTime(punchSuccess.server_timestamp, timeZone)}
          </Text>
          <Text variant="bodyMedium" style={styles.successDetail}>
            <Text style={styles.boldLabel}>Verified Distance: </Text>
            {formatMeters(punchSuccess.distance_meters)}
          </Text>
          <Text variant="bodyMedium" style={styles.successDetail}>
            <Text style={styles.boldLabel}>Visit Type: </Text>
            {punchSuccess.is_planned ? 'Planned Visit' : 'Unplanned Visit'}
          </Text>

          <View style={styles.successActions}>
            <Button
              mode="contained"
              onPress={() => router.replace('/(tabs)/history')}
              style={styles.flexButton}
            >
              View Today&apos;s Visits
            </Button>
            <Button mode="outlined" onPress={() => router.back()} style={styles.flexButton}>
              Back to List
            </Button>
          </View>
        </Surface>
      ) : (
        <>
          <Surface style={styles.card} elevation={0}>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              GPS Verification
            </Text>
            <Text variant="bodySmall" style={styles.sectionSubtitle}>
              Your location is checked once when you tap Punch IN—never tracked in the background.
            </Text>

            {gpsReading ? (
              <View style={styles.readingGrid}>
                <View
                  style={[
                    styles.readingBox,
                    withinRangePreview ? styles.readingOk : styles.readingWarn,
                  ]}
                >
                  <Text variant="labelSmall" style={styles.ruleLabel}>
                    Distance (Preview)
                  </Text>
                  <Text
                    variant="titleMedium"
                    style={[
                      styles.readingValue,
                      { color: withinRangePreview ? fieldlyColors.success : fieldlyColors.error },
                    ]}
                  >
                    {formatMeters(previewDistance)}
                  </Text>
                  <Text variant="labelSmall" style={styles.readingHint}>
                    {withinRangePreview ? 'Inside premises' : 'Outside premises'}
                  </Text>
                </View>

                <View
                  style={[styles.readingBox, accuracyOk ? styles.readingOk : styles.readingWarn]}
                >
                  <Text variant="labelSmall" style={styles.ruleLabel}>
                    GPS Accuracy
                  </Text>
                  <Text
                    variant="titleMedium"
                    style={[
                      styles.readingValue,
                      { color: accuracyOk ? fieldlyColors.success : fieldlyColors.warning },
                    ]}
                  >
                    ± {formatMeters(gpsReading.accuracyMeters)}
                  </Text>
                  <Text variant="labelSmall" style={styles.readingHint}>
                    {accuracyOk ? 'Signal clear' : 'Move to open spot'}
                  </Text>
                </View>
              </View>
            ) : null}

            {warningMessage ? (
              <View style={styles.warningBox}>
                <MaterialCommunityIcons name="alert-circle" size={20} color={fieldlyColors.error} />
                <Text variant="bodySmall" style={styles.warningText}>
                  {warningMessage}
                </Text>
              </View>
            ) : null}

            <Button
              mode="outlined"
              icon="crosshairs-gps"
              onPress={handleCheckLocation}
              loading={busyAction === 'gps'}
              disabled={busyAction !== null}
              style={styles.secondaryButton}
            >
              Check My GPS Position
            </Button>

            <Button
              mode="contained"
              icon="map-marker-check"
              onPress={handlePunchIn}
              loading={busyAction === 'punch'}
              disabled={busyAction !== null}
              contentStyle={styles.punchButtonContent}
              style={styles.punchButton}
            >
              Punch IN at This Location
            </Button>
          </Surface>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
    backgroundColor: fieldlyColors.background,
    flexGrow: 1,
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
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  customerName: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  customerCode: {
    color: fieldlyColors.textSubtle,
    marginTop: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
  },
  infoText: {
    flex: 1,
    color: fieldlyColors.textMuted,
  },
  coordText: {
    color: fieldlyColors.textSubtle,
  },
  ruleStrip: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: fieldlyColors.surfaceVariant,
  },
  ruleItem: {
    flex: 1,
    alignItems: 'center',
  },
  ruleDivider: {
    width: 1,
    backgroundColor: fieldlyColors.border,
  },
  ruleLabel: {
    color: fieldlyColors.textSubtle,
  },
  ruleValue: {
    fontWeight: '700',
    color: fieldlyColors.text,
    marginTop: 2,
  },
  sectionTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  sectionSubtitle: {
    color: fieldlyColors.textMuted,
    marginTop: 4,
  },
  readingGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  readingBox: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  readingOk: {
    backgroundColor: fieldlyColors.successBg,
    borderColor: '#BBF7D0',
  },
  readingWarn: {
    backgroundColor: fieldlyColors.warningBg,
    borderColor: '#FDE68A',
  },
  readingValue: {
    fontWeight: '700',
    marginTop: 2,
  },
  readingHint: {
    color: fieldlyColors.textMuted,
    marginTop: 2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: fieldlyColors.errorBg,
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  warningText: {
    flex: 1,
    color: fieldlyColors.error,
    fontWeight: '500',
  },
  secondaryButton: {
    marginTop: 16,
    borderRadius: 12,
  },
  punchButton: {
    marginTop: 10,
    borderRadius: 12,
  },
  punchButtonContent: {
    paddingVertical: 8,
  },
  successCard: {
    backgroundColor: fieldlyColors.successBg,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#86EFAC',
    gap: 8,
  },
  successHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  successTitle: {
    color: fieldlyColors.success,
    fontWeight: '700',
  },
  successDetail: {
    color: fieldlyColors.text,
  },
  boldLabel: {
    fontWeight: '700',
  },
  successActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  flexButton: {
    flex: 1,
    borderRadius: 10,
  },
});
