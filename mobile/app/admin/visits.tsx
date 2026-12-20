import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FieldlyAlert, StatusPill, type FieldlyAlertTone } from '@/components/ui';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  grantRevisitForVisitAsAdmin,
  listAllVisitsForAdmin,
  type AdminVisitItem,
} from '@/services/admin';
import { formatDateTime, formatMeters, formatPlaceLabel } from '@/utils/format';

export default function AdminVisitsScreen() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  const [visits, setVisits] = useState<AdminVisitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyVisitId, setBusyVisitId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    tone: FieldlyAlertTone;
    title: string;
    message: string;
  }>({ visible: false, tone: 'success', title: '', message: '' });

  const loadVisits = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const items = await listAllVisitsForAdmin(150);
      setVisits(items);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load visits.');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      await loadVisits();
      if (active) setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, loadVisits]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadVisits();
    setRefreshing(false);
  }, [loadVisits]);

  async function handleAllowRevisit(item: AdminVisitItem) {
    setBusyVisitId(item.visit.id);
    try {
      await grantRevisitForVisitAsAdmin({
        employeeId: item.visit.employee_id,
        customerId: item.visit.customer_id,
        visitDate: item.visit.visit_date,
      });
      setAlertState({
        visible: true,
        tone: 'success',
        title: 'Re-visit Allowed',
        message: `${item.employeeName} can now punch in once more at ${item.customerName} on ${item.visit.visit_date}.`,
      });
    } catch (err) {
      setAlertState({
        visible: true,
        tone: 'danger',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to allow re-visit.',
      });
    } finally {
      setBusyVisitId(null);
    }
  }

  if (!isAdmin) {
    return (
      <View style={styles.centered}>
        <Text variant="titleMedium">Admin access required</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {errorMessage ? (
        <View style={styles.errorBox}>
          <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
          <Text variant="bodySmall" style={styles.errorText}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <FlatList
        data={visits}
        keyExtractor={(item) => item.visit.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={fieldlyColors.primary}
          />
        }
        renderItem={({ item }) => {
          const place =
            item.placeLabel ?? formatPlaceLabel(item.customerName, item.customerAddress);
          const isBusy = busyVisitId === item.visit.id;

          return (
            <Surface style={styles.card} elevation={0}>
              <View style={styles.headerRow}>
                <Text variant="titleSmall" style={styles.place} numberOfLines={2}>
                  {place}
                </Text>
                <StatusPill
                  label={item.visit.is_planned ? 'PLANNED' : 'UNPLANNED'}
                  tone={item.visit.is_planned ? 'amber' : 'neutral'}
                />
              </View>

              <View style={styles.metaRow}>
                <MaterialCommunityIcons
                  name="account-outline"
                  size={15}
                  color={fieldlyColors.primaryDark}
                />
                <Text variant="bodySmall" style={styles.metaTextStrong}>
                  {item.employeeName}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={15}
                  color={fieldlyColors.textSubtle}
                />
                <Text variant="bodySmall" style={styles.metaText}>
                  {formatDateTime(item.visit.punch_in_at, timeZone)}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <MaterialCommunityIcons
                  name="map-marker-distance"
                  size={15}
                  color={fieldlyColors.textSubtle}
                />
                <Text variant="bodySmall" style={styles.metaText}>
                  Distance: {formatMeters(item.distanceMeters)} • GPS ±
                  {formatMeters(item.accuracyMeters)}
                </Text>
              </View>

              <View style={styles.actionRow}>
                <Button
                  mode="outlined"
                  compact
                  icon="refresh"
                  loading={isBusy}
                  disabled={busyVisitId !== null}
                  textColor={fieldlyColors.onPrimaryContainer}
                  onPress={() => void handleAllowRevisit(item)}
                  style={styles.revisitButton}
                >
                  Allow Re-visit
                </Button>
              </View>
            </Surface>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text variant="titleMedium" style={styles.emptyTitle}>
              No visits recorded yet
            </Text>
            <Text variant="bodySmall" style={styles.emptySubtitle}>
              Employee Punch IN records will appear here automatically.
            </Text>
          </View>
        }
      />

      <FieldlyAlert
        visible={alertState.visible}
        tone={alertState.tone}
        title={alertState.title}
        message={alertState.message}
        onClose={() => setAlertState((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: fieldlyColors.background,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: fieldlyColors.errorBg,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  listContent: {
    padding: 16,
    gap: 12,
    flexGrow: 1,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE9E6',
    gap: 7,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  place: {
    flex: 1,
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    color: fieldlyColors.textMuted,
  },
  metaTextStrong: {
    color: fieldlyColors.text,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: fieldlyColors.surfaceVariant,
  },
  revisitButton: {
    borderRadius: 999,
    borderColor: fieldlyColors.warningBorder,
    backgroundColor: fieldlyColors.primaryContainer,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 64,
    gap: 6,
  },
  emptyTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
  },
});
