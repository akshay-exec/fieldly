import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { fetchMobileAdminSummary, type MobileAdminSummary } from '@/services/admin';
import { formatDateTime, formatMeters } from '@/utils/format';

export default function MobileAdminScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  const [summary, setSummary] = useState<MobileAdminSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await fetchMobileAdminSummary(timeZone);
      setSummary(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load admin overview.');
    }
  }, [isAdmin, timeZone]);

  useFocusEffect(
    useCallback(() => {
      if (!isAdmin) {
        setLoading(false);
        return;
      }
      let active = true;
      async function run() {
        await loadSummary();
        if (active) setLoading(false);
      }
      void run();
      return () => {
        active = false;
      };
    }, [isAdmin, loadSummary]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadSummary();
    setRefreshing(false);
  }, [loadSummary]);

  if (!isAdmin) {
    return (
      <View style={styles.centered}>
        <MaterialCommunityIcons
          name="shield-lock-outline"
          size={44}
          color={fieldlyColors.warning}
        />
        <Text variant="titleMedium" style={styles.guardTitle}>
          Admin access required
        </Text>
        <Text variant="bodySmall" style={styles.guardSubtitle}>
          This section is available only to active administrator accounts.
        </Text>
      </View>
    );
  }

  if (loading && !summary) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={fieldlyColors.primary}
        />
      }
    >
      {errorMessage ? (
        <View style={styles.errorBox}>
          <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
          <Text variant="bodySmall" style={styles.errorText}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <View style={styles.kpiGrid}>
        <KpiCard
          label="Active Customers"
          value={summary ? `${summary.activeCustomers}` : '—'}
          hint={summary ? `${summary.totalCustomers} total` : undefined}
          icon="store-outline"
        />
        <KpiCard
          label="Today's Visits"
          value={summary ? `${summary.todayVisits}` : '—'}
          hint="Verified Punch INs"
          icon="clipboard-check-outline"
        />
        <KpiCard
          label="Active Employees"
          value={summary ? `${summary.activeEmployees}` : '—'}
          hint="Field staff"
          icon="account-group-outline"
        />
        <KpiCard
          label="Active Admins"
          value={summary ? `${summary.activeAdmins}` : '—'}
          hint="Managers"
          icon="shield-account-outline"
        />
      </View>

      <Surface style={styles.sectionCard} elevation={0}>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          Quick Actions
        </Text>

        <ActionRow
          icon="map-marker-path"
          title="Daily Planned Routes"
          subtitle="Assign & order daily stops (~35 customers/day)"
          onPress={() => router.push('/admin/routes')}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="store-edit-outline"
          title="Manage Customers"
          subtitle="Add, edit, deactivate, or set GPS from your phone"
          onPress={() => router.push('/admin/customers')}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="account-group-outline"
          title="Employees & Admins"
          subtitle="Create logins, switch roles, deactivate users"
          onPress={() => router.push('/admin/employees')}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="format-list-bulleted"
          title="All Employee Visits"
          subtitle="View every verified Punch IN with distance & time"
          onPress={() => router.push('/admin/visits')}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="chart-bar"
          title="Daily Reports"
          subtitle="Total, unique, planned vs. unplanned per day"
          onPress={() => router.push('/admin/reports')}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="tune-variant"
          title="Attendance Rules"
          subtitle="Adjust default 20 m distance & GPS accuracy limit"
          onPress={() => router.push('/admin/settings')}
        />
      </Surface>

      <Surface style={styles.sectionCard} elevation={0}>
        <View style={styles.sectionHeaderRow}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            Recent Blocked Attempts
          </Text>
          <View style={styles.countBadge}>
            <Text variant="labelSmall" style={styles.countBadgeText}>
              Today: {summary?.rejectedToday ?? 0}
            </Text>
          </View>
        </View>

        {!summary || summary.recentRejections.length === 0 ? (
          <Text variant="bodySmall" style={styles.emptyText}>
            No blocked Punch IN attempts yet.
          </Text>
        ) : (
          <View style={styles.rejectionList}>
            {summary.recentRejections.map((log) => (
              <View key={log.id} style={styles.rejectionItem}>
                <Text variant="labelMedium" style={styles.rejectionTitle}>
                  {log.action.replace('punch_in.rejected_', '').replaceAll('_', ' ')}
                </Text>
                <Text variant="bodySmall" style={styles.rejectionMeta}>
                  {formatDateTime(log.created_at, timeZone)}
                </Text>
                {typeof log.metadata?.distance_meters === 'number' ? (
                  <Text variant="bodySmall" style={styles.rejectionMeta}>
                    Distance: {formatMeters(log.metadata.distance_meters)} (allowed:{' '}
                    {formatMeters(log.metadata.allowed_radius_meters as number)})
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </Surface>

      <Text variant="bodySmall" style={styles.webNote}>
        New user creation runs through the secure Supabase Edge Function (create-employee)—no secret
        keys are stored on this phone.
      </Text>
    </ScrollView>
  );
}

function KpiCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  return (
    <Surface style={styles.kpiCard} elevation={0}>
      <View style={styles.kpiTop}>
        <Text variant="labelSmall" style={styles.kpiLabel} numberOfLines={1}>
          {label}
        </Text>
        <MaterialCommunityIcons name={icon} size={18} color={fieldlyColors.primary} />
      </View>
      <Text variant="headlineMedium" style={styles.kpiValue}>
        {value}
      </Text>
      {hint ? (
        <Text variant="labelSmall" style={styles.kpiHint}>
          {hint}
        </Text>
      ) : null}
    </Surface>
  );
}

function ActionRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.actionRow, pressed && styles.actionPressed]}
    >
      <View style={styles.actionIcon}>
        <MaterialCommunityIcons name={icon} size={22} color={fieldlyColors.primary} />
      </View>
      <View style={styles.actionText}>
        <Text variant="titleSmall" style={styles.actionTitle}>
          {title}
        </Text>
        <Text variant="bodySmall" style={styles.actionSubtitle}>
          {subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={fieldlyColors.textSubtle} />
    </Pressable>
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
    gap: 8,
  },
  guardTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  guardSubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: fieldlyColors.errorBg,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48.4%',
    backgroundColor: fieldlyColors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  kpiTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  kpiLabel: {
    flex: 1,
    color: fieldlyColors.textMuted,
  },
  kpiValue: {
    fontWeight: '700',
    color: fieldlyColors.text,
    marginTop: 6,
  },
  kpiHint: {
    color: fieldlyColors.textSubtle,
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
    marginBottom: 8,
  },
  countBadge: {
    backgroundColor: fieldlyColors.warningBg,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 8,
  },
  countBadgeText: {
    color: fieldlyColors.warning,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actionPressed: {
    opacity: 0.7,
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: fieldlyColors.primaryContainer,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionText: {
    flex: 1,
  },
  actionTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  actionSubtitle: {
    color: fieldlyColors.textMuted,
    marginTop: 1,
  },
  divider: {
    height: 1,
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  emptyText: {
    color: fieldlyColors.textSubtle,
  },
  rejectionList: {
    gap: 8,
  },
  rejectionItem: {
    backgroundColor: fieldlyColors.warningBg,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  rejectionTitle: {
    color: fieldlyColors.warning,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  rejectionMeta: {
    color: '#78350F',
  },
  webNote: {
    color: fieldlyColors.textSubtle,
    textAlign: 'center',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
});
