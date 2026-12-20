import { useCallback, useLayoutEffect, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ActivityIndicator, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FadeSlideIn, FieldlyAlert, type FieldlyAlertTone } from '@/components/ui';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchMobileAdminSummary,
  resetBlockedAttemptsAsAdmin,
  type MobileAdminSummary,
} from '@/services/admin';
import { formatMeters, formatTime } from '@/utils/format';

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export default function MobileAdminScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => router.push('/profile')}
          hitSlop={8}
          accessibilityLabel="Open profile"
          style={({ pressed }) => [styles.headerProfileBtn, pressed && styles.actionPressed]}
        >
          <MaterialCommunityIcons
            name="account-outline"
            size={21}
            color={fieldlyColors.primaryBright}
          />
        </Pressable>
      ),
    });
  }, [navigation, router]);

  const [summary, setSummary] = useState<MobileAdminSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resettingLogs, setResettingLogs] = useState(false);
  const [resetConfirmVisible, setResetConfirmVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    tone: FieldlyAlertTone;
    title: string;
    message: string;
  }>({ visible: false, tone: 'success', title: '', message: '' });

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

  const handleConfirmResetBlocked = useCallback(async () => {
    if (resettingLogs) return;
    setResetConfirmVisible(false);
    setResettingLogs(true);
    try {
      await resetBlockedAttemptsAsAdmin();
      await loadSummary();
      setAlertState({
        visible: true,
        tone: 'success',
        title: 'Blocked Attempts Cleared',
        message: 'All blocked Punch IN logs have been cleared from the database.',
      });
    } catch (err) {
      setAlertState({
        visible: true,
        tone: 'danger',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Unable to reset blocked attempts.',
      });
    } finally {
      setResettingLogs(false);
    }
  }, [resettingLogs, loadSummary]);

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
        <ActivityIndicator size="large" color={fieldlyColors.primaryBright} />
      </View>
    );
  }

  const showBlockedAttempts = summary?.showBlockedAttempts ?? true;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={fieldlyColors.primaryBright}
          />
        }
      >
        {/* Charcoal Command KPI Header */}
        <View style={styles.heroPanel}>
          <View style={styles.kpiGrid}>
            <KpiCard
              label="CUSTOMERS"
              value={summary ? `${summary.activeCustomers}` : '—'}
              hint={summary ? `${summary.totalCustomers} total` : undefined}
              icon="store-outline"
              accent
              onPress={() => router.push('/admin/customers')}
            />
            <KpiCard
              label="TODAY'S VISITS"
              value={summary ? `${summary.todayVisits}` : '—'}
              hint="Verified"
              icon="clipboard-check-outline"
              accent
              onPress={() => router.push('/admin/visits')}
            />
            <KpiCard
              label="EMPLOYEES"
              value={summary ? `${summary.activeEmployees}` : '—'}
              hint="Field staff"
              icon="account-group-outline"
              onPress={() =>
                router.push({ pathname: '/admin/employees', params: { role: 'employee' } })
              }
            />
            <KpiCard
              label="ADMINS"
              value={summary ? `${summary.activeAdmins}` : '—'}
              hint="Managers"
              icon="shield-account-outline"
              onPress={() =>
                router.push({ pathname: '/admin/employees', params: { role: 'admin' } })
              }
            />
            <KpiCard
              label="CONFIGURATION"
              value={summary ? `${summary.defaultRadiusMeters}/${summary.maxAccuracyMeters}` : '—'}
              hint="Distance & GPS"
              icon="tune-variant"
              onPress={() => router.push('/admin/settings')}
            />
          </View>
        </View>

        <View style={styles.bodyPad}>
          {errorMessage ? (
            <View style={styles.errorBox}>
              <MaterialCommunityIcons name="alert-circle" size={18} color="#FCA5A5" />
              <Text variant="bodySmall" style={styles.errorText}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {showBlockedAttempts ? (
            <FadeSlideIn delay={40}>
              <View style={styles.blockedCard}>
                <View style={styles.blockedHeader}>
                  <View style={styles.blockedTitleGroup}>
                    <MaterialCommunityIcons
                      name="shield-alert-outline"
                      size={17}
                      color={fieldlyColors.primaryBright}
                    />
                    <Text variant="labelSmall" style={styles.blockedTitle}>
                      BLOCKED ATTEMPTS
                    </Text>
                  </View>

                  <View style={styles.blockedActions}>
                    <View style={styles.blockedCountBadge}>
                      <Text style={styles.blockedCountText}>{summary?.rejectedToday ?? 0}</Text>
                    </View>
                    <Pressable
                      disabled={resettingLogs}
                      onPress={() => setResetConfirmVisible(true)}
                      hitSlop={8}
                      accessibilityLabel="Reset blocked attempts"
                      style={({ pressed }) => [
                        styles.blockedResetBtn,
                        resettingLogs && styles.blockedBtnDisabled,
                        pressed && styles.actionPressed,
                      ]}
                    >
                      {resettingLogs ? (
                        <ActivityIndicator size={13} color={fieldlyColors.primaryBright} />
                      ) : (
                        <MaterialCommunityIcons
                          name="restore"
                          size={15}
                          color={fieldlyColors.primaryBright}
                        />
                      )}
                    </Pressable>
                  </View>
                </View>

                <View style={styles.blockedBody}>
                  {!summary || summary.recentRejections.length === 0 ? (
                    <Text style={styles.blockedEmpty}>No blocked Punch IN attempts today.</Text>
                  ) : (
                    <View style={styles.blockedLogList}>
                      {summary.recentRejections.map((log) => {
                        const reason = log.action
                          .replace('punch_in.rejected_', '')
                          .replaceAll('_', ' ');
                        const hasDistance = typeof log.metadata?.distance_meters === 'number';
                        const distText = hasDistance
                          ? ` ${formatMeters(log.metadata.distance_meters as number)}/${formatMeters(log.metadata.allowed_radius_meters as number)}`
                          : '';

                        return (
                          <View key={log.id} style={styles.blockedLine}>
                            <Text style={styles.blockedLineText}>
                              <Text style={styles.blockedTime}>
                                [{formatTime(log.created_at, timeZone)}]
                              </Text>{' '}
                              <Text style={styles.blockedEmp}>{log.employeeName}</Text>{' '}
                              <Text style={styles.blockedSep}>›</Text>{' '}
                              <Text style={styles.blockedReason}>{reason}</Text>
                              {distText ? <Text style={styles.blockedDist}>{distText}</Text> : null}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </View>
            </FadeSlideIn>
          ) : null}
        </View>
      </ScrollView>

      <FieldlyAlert
        visible={resetConfirmVisible}
        tone="danger"
        title="Reset Blocked Attempts?"
        message="This will permanently clear all blocked Punch IN logs from the database."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        onCancel={() => setResetConfirmVisible(false)}
        onClose={() => void handleConfirmResetBlocked()}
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

function KpiCard({
  label,
  value,
  hint,
  icon,
  accent,
  onPress,
}: {
  label: string;
  value?: string;
  hint?: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  accent?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.kpiCard, pressed && styles.kpiCardPressed]}
    >
      <View style={styles.kpiTop}>
        <Text variant="labelSmall" style={styles.kpiLabel} numberOfLines={1}>
          {label}
        </Text>
        <MaterialCommunityIcons
          name={icon}
          size={17}
          color={accent ? fieldlyColors.primaryBright : fieldlyColors.onCharcoalMuted}
        />
      </View>
      {value ? (
        <Text
          variant="headlineMedium"
          style={[
            styles.kpiValue,
            { color: accent ? fieldlyColors.primaryBright : fieldlyColors.onCharcoal },
          ]}
        >
          {value}
        </Text>
      ) : null}
      {hint ? (
        <Text variant="labelSmall" style={styles.kpiHint}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: fieldlyColors.charcoal,
  },
  container: {
    backgroundColor: fieldlyColors.charcoal,
    flexGrow: 1,
    paddingBottom: 28,
  },
  headerProfileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  actionPressed: {
    opacity: 0.72,
  },
  heroPanel: {
    backgroundColor: fieldlyColors.charcoal,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
  },
  bodyPad: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 14,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: fieldlyColors.charcoal,
    gap: 8,
  },
  guardTitle: {
    fontWeight: '700',
    color: fieldlyColors.onCharcoal,
  },
  guardSubtitle: {
    color: fieldlyColors.onCharcoalMuted,
    textAlign: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(185, 28, 28, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  errorText: {
    flex: 1,
    color: '#FECACA',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48.4%',
    backgroundColor: fieldlyColors.charcoalElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
  },
  kpiCardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  kpiTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  kpiLabel: {
    flex: 1,
    color: fieldlyColors.onCharcoalMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  kpiValue: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 6,
  },
  kpiHint: {
    color: fieldlyColors.onCharcoalMuted,
    fontSize: 11,
    marginTop: 2,
  },
  blockedCard: {
    backgroundColor: fieldlyColors.charcoalElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
    padding: 14,
    gap: 12,
  },
  blockedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: fieldlyColors.charcoalBorder,
  },
  blockedTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  blockedTitle: {
    color: fieldlyColors.onCharcoalMuted,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  blockedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  blockedCountBadge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  blockedCountText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: fieldlyColors.primaryBright,
  },
  blockedResetBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: fieldlyColors.charcoal,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  blockedBtnDisabled: {
    opacity: 0.45,
  },
  blockedBody: {
    gap: 8,
  },
  blockedEmpty: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    color: fieldlyColors.onCharcoalMuted,
    paddingVertical: 8,
  },
  blockedLogList: {
    gap: 8,
  },
  blockedLine: {
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(245, 158, 11, 0.55)',
    paddingLeft: 10,
  },
  blockedLineText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    lineHeight: 17,
    color: fieldlyColors.onCharcoal,
  },
  blockedTime: {
    color: fieldlyColors.onCharcoalMuted,
  },
  blockedEmp: {
    color: fieldlyColors.primaryBright,
    fontWeight: '700',
  },
  blockedSep: {
    color: fieldlyColors.onCharcoalMuted,
  },
  blockedReason: {
    color: fieldlyColors.onCharcoal,
  },
  blockedDist: {
    color: '#FCA5A5',
  },
});
