import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { listAllVisitsForAdmin, type AdminVisitItem } from '@/services/admin';
import { formatDateTime, formatMeters, formatPlaceLabel } from '@/utils/format';

export default function AdminVisitsScreen() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  const [visits, setVisits] = useState<AdminVisitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

          return (
            <Surface style={styles.card} elevation={0}>
              <View style={styles.headerRow}>
                <Text variant="titleSmall" style={styles.place} numberOfLines={2}>
                  {place}
                </Text>
                <View
                  style={[
                    styles.typeBadge,
                    item.visit.is_planned ? styles.plannedBg : styles.adhocBg,
                  ]}
                >
                  <Text
                    variant="labelSmall"
                    style={item.visit.is_planned ? styles.plannedText : styles.adhocText}
                  >
                    {item.visit.is_planned ? 'Planned' : 'Unplanned'}
                  </Text>
                </View>
              </View>

              <View style={styles.metaRow}>
                <MaterialCommunityIcons
                  name="account-outline"
                  size={15}
                  color={fieldlyColors.textSubtle}
                />
                <Text variant="bodySmall" style={styles.metaText}>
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
    borderRadius: 10,
    backgroundColor: fieldlyColors.errorBg,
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
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  place: {
    flex: 1,
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  typeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  plannedBg: {
    backgroundColor: fieldlyColors.primaryContainer,
  },
  adhocBg: {
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  plannedText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '600',
  },
  adhocText: {
    color: fieldlyColors.textMuted,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    color: fieldlyColors.textMuted,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 64,
    gap: 6,
  },
  emptyTitle: {
    fontWeight: '600',
    color: fieldlyColors.text,
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
  },
});
