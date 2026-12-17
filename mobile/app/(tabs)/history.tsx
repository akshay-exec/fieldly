import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { fetchTodayVisits, type TodayVisitItem } from '@/services/attendance';
import { formatDateTime, formatMeters, formatPlaceLabel } from '@/utils/format';

export default function TodayHistoryScreen() {
  const { session, profile } = useAuth();
  const [visits, setVisits] = useState<TodayVisitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const userId = session?.user.id ?? null;
  const timeZone = profile?.timezone;

  const loadVisits = useCallback(async () => {
    if (!userId) return;
    setErrorMessage(null);
    try {
      const items = await fetchTodayVisits(userId, timeZone);
      setVisits(items);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load visits.');
    }
  }, [userId, timeZone]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function run() {
        setLoading(true);
        await loadVisits();
        if (active) setLoading(false);
      }
      void run();
      return () => {
        active = false;
      };
    }, [loadVisits]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadVisits();
    setRefreshing(false);
  }, [loadVisits]);

  if (loading && visits.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.summaryBar}>
        <View>
          <Text variant="labelSmall" style={styles.summaryLabel}>
            Completed Today
          </Text>
          <Text variant="headlineSmall" style={styles.summaryValue}>
            {visits.length}
          </Text>
        </View>
        <View style={styles.summaryBadge}>
          <MaterialCommunityIcons
            name="check-decagram-outline"
            size={18}
            color={fieldlyColors.primary}
          />
          <Text variant="labelMedium" style={styles.summaryBadgeText}>
            GPS Verified
          </Text>
        </View>
      </View>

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
            item.punchInEvent?.place_label ??
            formatPlaceLabel(item.customerName, item.customerAddress);

          return (
            <Surface style={styles.visitCard} elevation={0}>
              <View style={styles.cardHeader}>
                <Text variant="titleMedium" style={styles.placeTitle} numberOfLines={2}>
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

              <View style={styles.detailRow}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={16}
                  color={fieldlyColors.textSubtle}
                />
                <Text variant="bodySmall" style={styles.detailText}>
                  {formatDateTime(item.visit.punch_in_at, profile?.timezone)}
                </Text>
              </View>

              {item.punchInEvent ? (
                <View style={styles.detailRow}>
                  <MaterialCommunityIcons
                    name="map-marker-distance"
                    size={16}
                    color={fieldlyColors.textSubtle}
                  />
                  <Text variant="bodySmall" style={styles.detailText}>
                    Distance: {formatMeters(item.punchInEvent.distance_meters)} • GPS ±
                    {formatMeters(item.punchInEvent.accuracy_meters)}
                  </Text>
                </View>
              ) : null}
            </Surface>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <MaterialCommunityIcons
              name="clipboard-text-outline"
              size={44}
              color={fieldlyColors.textSubtle}
            />
            <Text variant="titleMedium" style={styles.emptyTitle}>
              No visits recorded today
            </Text>
            <Text variant="bodySmall" style={styles.emptySubtitle}>
              Select a customer from the Customers tab to record your first Punch IN.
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
  summaryBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: fieldlyColors.surface,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: fieldlyColors.border,
  },
  summaryLabel: {
    color: fieldlyColors.textSubtle,
  },
  summaryValue: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  summaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: fieldlyColors.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  summaryBadgeText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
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
  visitCard: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  placeTitle: {
    flex: 1,
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  typeBadge: {
    paddingHorizontal: 10,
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
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailText: {
    color: fieldlyColors.textMuted,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 64,
    gap: 8,
  },
  emptyTitle: {
    color: fieldlyColors.text,
    fontWeight: '600',
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
  },
});
