import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, ProgressBar, Surface, Text } from 'react-native-paper';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { fetchDailyReportsForAdmin, type DailyReportRow } from '@/services/admin';
import { PLANNED_DAILY_CUSTOMER_TARGET } from '../../../packages/shared/src/constants';

export default function AdminReportsScreen() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');

  const [rows, setRows] = useState<DailyReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await fetchDailyReportsForAdmin(500);
      setRows(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load reports.');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      await loadReports();
      if (active) setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, loadReports]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadReports();
    setRefreshing(false);
  }, [loadReports]);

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
          <Text variant="bodySmall" style={styles.errorText}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.date}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={fieldlyColors.primary}
          />
        }
        renderItem={({ item }) => {
          const progress = Math.min(1, item.uniqueCustomers / PLANNED_DAILY_CUSTOMER_TARGET);
          return (
            <Surface style={styles.card} elevation={0}>
              <View style={styles.headerRow}>
                <Text variant="titleMedium" style={styles.dateTitle}>
                  {item.date}
                </Text>
                <Text variant="labelMedium" style={styles.totalText}>
                  {item.totalVisits} visits
                </Text>
              </View>

              <ProgressBar
                progress={progress}
                color={fieldlyColors.primary}
                style={styles.progressBar}
              />
              <Text variant="bodySmall" style={styles.progressLabel}>
                {item.uniqueCustomers} / {PLANNED_DAILY_CUSTOMER_TARGET} unique customers
              </Text>

              <View style={styles.statsRow}>
                <View style={styles.statPill}>
                  <Text variant="labelSmall" style={styles.statLabel}>
                    Planned: {item.plannedVisits}
                  </Text>
                </View>
                <View style={styles.statPill}>
                  <Text variant="labelSmall" style={styles.statLabel}>
                    Unplanned: {item.unplannedVisits}
                  </Text>
                </View>
              </View>
            </Surface>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text variant="titleMedium" style={styles.emptyTitle}>
              No report data yet
            </Text>
            <Text variant="bodySmall" style={styles.emptySubtitle}>
              Daily summaries will appear once visits are recorded.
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
    margin: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: fieldlyColors.errorBg,
  },
  errorText: {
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
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  totalText: {
    color: fieldlyColors.primary,
    fontWeight: '700',
  },
  progressBar: {
    height: 8,
    borderRadius: 4,
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  progressLabel: {
    color: fieldlyColors.textMuted,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  statPill: {
    backgroundColor: fieldlyColors.surfaceVariant,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statLabel: {
    color: fieldlyColors.textMuted,
    fontWeight: '600',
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
