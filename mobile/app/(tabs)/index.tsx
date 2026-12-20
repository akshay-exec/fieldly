import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ActivityIndicator, Button, ProgressBar, Surface, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FadeSlideIn, FieldlyAlert, StatusPill, type FieldlyAlertTone } from '@/components/ui';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  grantRevisitForVisitAsAdmin,
  listProfilesForAdmin,
  removeDailyAssignmentAsAdmin,
  resetEmployeeDayAsAdmin,
  setDailyAssignmentRevisitAsAdmin,
} from '@/services/admin';
import { fetchTodayVisits } from '@/services/attendance';
import { fetchActiveCustomers, fetchTodayPlannedAssignments } from '@/services/customers';
import type { CustomerRecord, ProfileRecord } from '@/types';
import { formatTime, getTodayDateInTimezone } from '@/utils/format';
import {
  DEFAULT_TIMEZONE,
  PLANNED_DAILY_CUSTOMER_TARGET,
} from '../../../packages/shared/src/constants';

interface TodayDashboardItem {
  customer: CustomerRecord;
  assignmentId: string | null;
  isPlanned: boolean;
  sequenceOrder: number | null;
  allowRevisit: boolean;
  isVisited: boolean;
  lastPunchInAt: string | null;
  visitCount: number;
  visitDate: string | null;
}

function getFormattedToday(timeZone?: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timeZone ?? DEFAULT_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date());
}

export default function TodayDashboardScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const myUserId = session?.user.id ?? null;
  const timeZone = profile?.timezone;
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');

  const [employees, setEmployees] = useState<ProfileRecord[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);

  const [items, setItems] = useState<TodayDashboardItem[]>([]);
  const [totalVisitsToday, setTotalVisitsToday] = useState(0);
  const [totalPlannedToday, setTotalPlannedToday] = useState(0);
  const [totalUnplannedToday, setTotalUnplannedToday] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [repunchBusyId, setRepunchBusyId] = useState<string | null>(null);
  const [removingAssignmentId, setRemovingAssignmentId] = useState<string | null>(null);
  const [closedKeys, setClosedKeys] = useState<Set<string>>(() => new Set());
  const [resetConfirmVisible, setResetConfirmVisible] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    tone: FieldlyAlertTone;
    title: string;
    message: string;
  }>({ visible: false, tone: 'success', title: '', message: '' });

  const targetUserId = isAdmin ? selectedEmployeeId : myUserId;

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) ?? null,
    [employees, selectedEmployeeId],
  );

  // Admins get a compact custom top bar (employee chips + search icon, no "Fieldly" title).
  // Employees keep the standard header with Search + Profile icons.
  useLayoutEffect(() => {
    if (isAdmin) {
      navigation.setOptions({ headerShown: false });
      return;
    }

    navigation.setOptions({
      headerShown: true,
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/customers/search')}
            hitSlop={8}
            accessibilityLabel="Search all customers"
            style={({ pressed }) => [styles.headerIconBtn, pressed && styles.headerIconPressed]}
          >
            <MaterialCommunityIcons name="magnify" size={21} color={fieldlyColors.onCharcoal} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/profile')}
            hitSlop={8}
            accessibilityLabel="Open profile"
            style={({ pressed }) => [
              styles.headerIconBtn,
              styles.profileIconBtn,
              pressed && styles.headerIconPressed,
            ]}
          >
            <MaterialCommunityIcons
              name="account-outline"
              size={21}
              color={fieldlyColors.primaryBright}
            />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, router, isAdmin]);

  const loadEmployees = useCallback(async (): Promise<string | null> => {
    if (!isAdmin) return myUserId;
    const allProfiles = await listProfilesForAdmin();
    const activeEmployees = allProfiles.filter((p) => p.is_active && p.role === 'employee');
    setEmployees(activeEmployees);

    const nextId =
      selectedEmployeeId && activeEmployees.some((e) => e.id === selectedEmployeeId)
        ? selectedEmployeeId
        : (activeEmployees[0]?.id ?? null);

    setSelectedEmployeeId(nextId);
    return nextId;
  }, [isAdmin, myUserId, selectedEmployeeId]);

  const loadDayForUser = useCallback(
    async (employeeId: string | null) => {
      if (!employeeId) {
        setItems([]);
        setTotalVisitsToday(0);
        setTotalPlannedToday(0);
        setTotalUnplannedToday(0);
        setErrorMessage(null);
        return;
      }

      try {
        const [customerList, plannedMap, todayVisits] = await Promise.all([
          fetchActiveCustomers(),
          fetchTodayPlannedAssignments(employeeId, timeZone),
          fetchTodayVisits(employeeId, timeZone),
        ]);

        const customerById = new Map<string, CustomerRecord>();
        for (const c of customerList) {
          customerById.set(c.id, c);
        }

        const visitsByCustomer = new Map<
          string,
          { count: number; lastPunchInAt: string; visitDate: string }
        >();
        for (const v of todayVisits) {
          const existing = visitsByCustomer.get(v.visit.customer_id);
          if (existing) {
            existing.count += 1;
          } else {
            visitsByCustomer.set(v.visit.customer_id, {
              count: 1,
              lastPunchInAt: v.visit.punch_in_at,
              visitDate: v.visit.visit_date,
            });
          }
        }

        const dashboardIds = new Set<string>();
        plannedMap.forEach((_info, cid) => dashboardIds.add(cid));
        visitsByCustomer.forEach((_info, cid) => dashboardIds.add(cid));

        const built: TodayDashboardItem[] = [];
        dashboardIds.forEach((cid) => {
          const customer = customerById.get(cid);
          if (!customer) return;
          const visitInfo = visitsByCustomer.get(cid);
          const plannedInfo = plannedMap.get(cid);
          built.push({
            customer,
            assignmentId: plannedInfo?.assignmentId ?? null,
            isPlanned: Boolean(plannedInfo),
            sequenceOrder: plannedInfo?.sequenceOrder ?? null,
            allowRevisit: Boolean(plannedInfo?.allowRevisit),
            isVisited: Boolean(visitInfo),
            lastPunchInAt: visitInfo?.lastPunchInAt ?? null,
            visitCount: visitInfo?.count ?? 0,
            visitDate: visitInfo?.visitDate ?? null,
          });
        });

        built.sort((a, b) => {
          const aDone = a.isVisited && !a.allowRevisit;
          const bDone = b.isVisited && !b.allowRevisit;
          if (aDone !== bDone) return aDone ? 1 : -1;
          if (!aDone && !bDone) {
            const seqA = a.sequenceOrder ?? Number.MAX_SAFE_INTEGER;
            const seqB = b.sequenceOrder ?? Number.MAX_SAFE_INTEGER;
            if (seqA !== seqB) return seqA - seqB;
            return a.customer.name.localeCompare(b.customer.name);
          }
          return (b.lastPunchInAt ?? '').localeCompare(a.lastPunchInAt ?? '');
        });

        setItems(built);
        setTotalVisitsToday(todayVisits.length);
        setTotalPlannedToday(plannedMap.size);
        setTotalUnplannedToday(todayVisits.filter((v) => !v.visit.is_planned).length);
        setErrorMessage(null);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load today dashboard.');
      }
    },
    [timeZone],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function run() {
        try {
          const uid = await loadEmployees();
          if (active) {
            await loadDayForUser(uid);
          }
        } catch (err) {
          if (active) {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to load dashboard.');
          }
        } finally {
          if (active) setLoading(false);
        }
      }
      void run();
      return () => {
        active = false;
      };
    }, [loadEmployees, loadDayForUser]),
  );

  const handleSelectEmployee = useCallback(
    async (employeeId: string) => {
      if (employeeId === selectedEmployeeId) return;
      setSelectedEmployeeId(employeeId);
      setLoading(true);
      await loadDayForUser(employeeId);
      setLoading(false);
    },
    [selectedEmployeeId, loadDayForUser],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setClosedKeys(new Set());
    try {
      const uid = isAdmin ? await loadEmployees() : myUserId;
      await loadDayForUser(uid);
    } finally {
      setRefreshing(false);
    }
  }, [isAdmin, loadEmployees, myUserId, loadDayForUser]);

  const openGoogleMaps = useCallback((customer: CustomerRecord) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${customer.latitude},${customer.longitude}`;
    void Linking.openURL(url).catch(() => {
      setErrorMessage('Unable to open Google Maps on this device.');
    });
  }, []);

  const handleToggleRepunch = useCallback(
    async (item: TodayDashboardItem) => {
      if (!targetUserId || repunchBusyId !== null) return;
      setRepunchBusyId(item.customer.id);
      try {
        if (item.allowRevisit) {
          if (item.assignmentId) {
            await setDailyAssignmentRevisitAsAdmin(item.assignmentId, false);
          }
          await loadDayForUser(targetUserId);
          setAlertState({
            visible: true,
            tone: 'amber',
            title: 'Repunch Cancelled',
            message: `${selectedEmployee?.full_name || 'Employee'} can no longer repunch ${item.customer.name} today.`,
          });
        } else {
          await grantRevisitForVisitAsAdmin({
            employeeId: targetUserId,
            customerId: item.customer.id,
            visitDate: item.visitDate ?? getTodayDateInTimezone(timeZone),
          });
          await loadDayForUser(targetUserId);
          setAlertState({
            visible: true,
            tone: 'success',
            title: 'Repunch Enabled',
            message: `${selectedEmployee?.full_name || 'Employee'} can now punch in once more at ${item.customer.name} today.`,
          });
        }
      } catch (err) {
        setAlertState({
          visible: true,
          tone: 'danger',
          title: item.allowRevisit ? 'Cancel Failed' : 'Repunch Failed',
          message: err instanceof Error ? err.message : 'Unable to update repunch status.',
        });
      } finally {
        setRepunchBusyId(null);
      }
    },
    [targetUserId, repunchBusyId, timeZone, loadDayForUser, selectedEmployee],
  );

  const handleRemovePlanned = useCallback(
    async (item: TodayDashboardItem) => {
      if (!item.assignmentId || !targetUserId || removingAssignmentId !== null) return;
      const dismissKey = `${targetUserId}:${item.customer.id}`;
      setRemovingAssignmentId(item.assignmentId);
      try {
        await removeDailyAssignmentAsAdmin(item.assignmentId);
        setClosedKeys((prev) => {
          const next = new Set(prev);
          next.add(dismissKey);
          return next;
        });
        setItems((prev) => prev.filter((row) => row.customer.id !== item.customer.id));
        await loadDayForUser(targetUserId);
      } catch (err) {
        setAlertState({
          visible: true,
          tone: 'danger',
          title: 'Remove Failed',
          message: err instanceof Error ? err.message : 'Unable to remove planned customer.',
        });
      } finally {
        setRemovingAssignmentId(null);
      }
    },
    [targetUserId, removingAssignmentId, loadDayForUser],
  );

  const handleConfirmResetToday = useCallback(async () => {
    if (!isAdmin || !targetUserId || resetting) return;
    setResetConfirmVisible(false);
    setResetting(true);
    try {
      const today = getTodayDateInTimezone(timeZone);
      await resetEmployeeDayAsAdmin(targetUserId, today);
      setClosedKeys(new Set());
      setItems([]);
      setTotalVisitsToday(0);
      setTotalPlannedToday(0);
      setTotalUnplannedToday(0);
      setErrorMessage(null);
      setAlertState({
        visible: true,
        tone: 'success',
        title: "Today's Data Reset",
        message: `Today's visits, GPS records, and planned stops have been cleared from the database for ${selectedEmployee?.full_name || 'this employee'}.`,
      });
    } catch (err) {
      setAlertState({
        visible: true,
        tone: 'danger',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Unable to reset today stats.',
      });
    } finally {
      setResetting(false);
    }
  }, [isAdmin, targetUserId, resetting, timeZone, selectedEmployee]);

  const visibleItems = useMemo(() => {
    if (!isAdmin || !targetUserId || closedKeys.size === 0) return items;
    return items.filter((item) => {
      if (item.isPlanned) return true;
      return !closedKeys.has(`${targetUserId}:${item.customer.id}`);
    });
  }, [isAdmin, targetUserId, closedKeys, items]);

  const todayLabel = useMemo(() => getFormattedToday(timeZone), [timeZone]);
  const goalDenominator = totalPlannedToday > 0 ? totalPlannedToday : PLANNED_DAILY_CUSTOMER_TARGET;
  const progressRatio = Math.min(1, totalVisitsToday / Math.max(1, goalDenominator));

  if (loading && items.length === 0 && !isAdmin) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
        <Text variant="bodyMedium" style={styles.loadingText}>
          Loading today&apos;s route...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Charcoal Hero Header */}
      <View style={[styles.heroWrap, isAdmin && { paddingTop: Math.max(12, insets.top + 8) }]}>
        {isAdmin ? (
          <View style={styles.adminTopBar}>
            <View style={styles.adminEmployeesScrollWrap}>
              {employees.length === 0 ? (
                <Text variant="bodySmall" style={styles.noEmployeeText}>
                  No active employees yet
                </Text>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.employeeChipRow}
                >
                  {employees.map((emp) => {
                    const active = emp.id === selectedEmployeeId;
                    return (
                      <Pressable
                        key={emp.id}
                        onPress={() => void handleSelectEmployee(emp.id)}
                        style={[styles.employeeChip, active && styles.employeeChipActive]}
                      >
                        <MaterialCommunityIcons
                          name="account-outline"
                          size={15}
                          color={
                            active ? fieldlyColors.onPrimaryDark : fieldlyColors.onCharcoalMuted
                          }
                        />
                        <Text
                          variant="labelMedium"
                          style={[styles.employeeChipText, active && styles.employeeChipTextActive]}
                        >
                          {emp.full_name || 'Employee'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {employees.length > 0 ? (
                <View pointerEvents="none" style={styles.chipRightFade}>
                  {[0.08, 0.2, 0.34, 0.5, 0.66, 0.8, 0.92, 1].map((alpha, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.chipFadeSlice,
                        { backgroundColor: `rgba(24, 24, 27, ${alpha})` },
                      ]}
                    />
                  ))}
                </View>
              ) : null}
            </View>

            <View style={styles.adminTopActions}>
              <Pressable
                disabled={!targetUserId || resetting}
                onPress={() => setResetConfirmVisible(true)}
                hitSlop={8}
                accessibilityLabel="Reset today stats"
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  (!targetUserId || resetting) && styles.headerIconDisabled,
                  pressed && styles.headerIconPressed,
                ]}
              >
                {resetting ? (
                  <ActivityIndicator size={16} color={fieldlyColors.primaryBright} />
                ) : (
                  <MaterialCommunityIcons
                    name="restore"
                    size={21}
                    color={fieldlyColors.primaryBright}
                  />
                )}
              </Pressable>
              <Pressable
                onPress={() => router.push('/customers/search')}
                hitSlop={8}
                accessibilityLabel="Search all customers"
                style={({ pressed }) => [styles.headerIconBtn, pressed && styles.headerIconPressed]}
              >
                <MaterialCommunityIcons name="magnify" size={21} color={fieldlyColors.onCharcoal} />
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.statCardsRow}>
          <View style={[styles.statPill, styles.statPillFeatured]}>
            <View style={styles.statTopLine}>
              <View style={styles.amberDot} />
              <Text variant="labelSmall" style={styles.statLabel}>
                DONE TODAY
              </Text>
            </View>
            <Text variant="headlineMedium" style={styles.statValueAmber}>
              {totalVisitsToday}
            </Text>
          </View>

          <View style={styles.statPill}>
            <Text variant="labelSmall" style={styles.statLabel}>
              PLANNED
            </Text>
            <Text variant="headlineMedium" style={styles.statValueLight}>
              {totalPlannedToday}
            </Text>
          </View>

          <View style={styles.statPill}>
            <Text variant="labelSmall" style={styles.statLabel}>
              UNPLANNED
            </Text>
            <Text variant="headlineMedium" style={styles.statValueLight}>
              {totalUnplannedToday}
            </Text>
          </View>
        </View>

        {!isAdmin ? (
          <View style={styles.progressSection}>
            <ProgressBar
              progress={progressRatio}
              color={fieldlyColors.primaryBright}
              style={styles.progressBar}
            />
            <View style={styles.progressMetaRow}>
              <Text variant="labelSmall" style={styles.progressMetaText}>
                {todayLabel}
              </Text>
              <Text variant="labelSmall" style={styles.progressMetaPct}>
                {Math.round(progressRatio * 100)}% of progress
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      {/* Rounded Content Sheet */}
      <View style={styles.sheetContainer}>
        {!isAdmin ? (
          <View style={styles.sectionHeader}>
            <Text variant="titleSmall" style={styles.sectionTitle}>
              Today&apos;s Customers
            </Text>
            <View style={styles.countChip}>
              <Text variant="labelSmall" style={styles.countChipText}>
                {items.length}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.listWrap}>
          {errorMessage ? (
            <View style={[styles.errorBox, isAdmin && styles.errorBoxAdminTop]}>
              <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
              <Text variant="bodySmall" style={styles.errorText}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {loading && isAdmin ? (
            <View style={styles.inlineLoading}>
              <ActivityIndicator size="small" color={fieldlyColors.primary} />
            </View>
          ) : (
            <FlatList
              data={visibleItems}
              keyExtractor={(item) => item.customer.id}
              contentContainerStyle={[
                styles.listContent,
                isAdmin
                  ? styles.listContentAdmin
                  : { paddingBottom: Math.max(32, insets.bottom + 24) },
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={fieldlyColors.primary}
                />
              }
              renderItem={({ item, index }) => {
                const {
                  customer,
                  assignmentId,
                  isPlanned,
                  sequenceOrder,
                  allowRevisit,
                  isVisited,
                  lastPunchInAt,
                } = item;
                const isBusyRepunch = repunchBusyId === customer.id;
                const isRemoving = assignmentId !== null && removingAssignmentId === assignmentId;

                const cardContent = (
                  <Surface style={styles.card} elevation={1}>
                    <View style={styles.cardMainRow}>
                      <View
                        style={[
                          styles.avatar,
                          isVisited ? styles.avatarVisited : styles.avatarPlanned,
                        ]}
                      >
                        {isVisited ? (
                          <MaterialCommunityIcons
                            name="check-bold"
                            size={20}
                            color={fieldlyColors.success}
                          />
                        ) : sequenceOrder ? (
                          <Text variant="titleSmall" style={styles.avatarSeqText}>
                            {sequenceOrder}
                          </Text>
                        ) : (
                          <MaterialCommunityIcons
                            name="store-marker-outline"
                            size={21}
                            color={fieldlyColors.success}
                          />
                        )}
                      </View>

                      <View style={styles.cardBody}>
                        <View style={styles.cardTopRow}>
                          <Text variant="titleMedium" style={styles.customerName} numberOfLines={1}>
                            {customer.name}
                          </Text>
                          <View style={styles.statusActionsRow}>
                            {isVisited ? (
                              <StatusPill label="VISITED" tone="success" />
                            ) : isPlanned ? (
                              <StatusPill label="PLANNED" tone="success" />
                            ) : null}
                            {isAdmin && isPlanned && assignmentId ? (
                              <Pressable
                                disabled={isRemoving}
                                onPress={() => void handleRemovePlanned(item)}
                                hitSlop={8}
                                accessibilityLabel={`Remove planned customer ${customer.name}`}
                                style={({ pressed }) => [
                                  styles.removePlannedBtn,
                                  pressed && styles.btnPressed,
                                ]}
                              >
                                {isRemoving ? (
                                  <ActivityIndicator size={12} color={fieldlyColors.error} />
                                ) : (
                                  <MaterialCommunityIcons
                                    name="close"
                                    size={14}
                                    color={fieldlyColors.textMuted}
                                  />
                                )}
                              </Pressable>
                            ) : null}
                          </View>
                        </View>

                        <Text variant="bodySmall" style={styles.addressText} numberOfLines={1}>
                          {customer.address?.trim() ||
                            `${customer.latitude.toFixed(5)}, ${customer.longitude.toFixed(5)}`}
                        </Text>

                        {isVisited && lastPunchInAt ? (
                          <View style={styles.visitedTimeRow}>
                            <MaterialCommunityIcons
                              name="clock-check-outline"
                              size={13}
                              color={fieldlyColors.success}
                            />
                            <Text variant="labelSmall" style={styles.visitedTimeText}>
                              Checked in {formatTime(lastPunchInAt, timeZone)}
                              {allowRevisit && isAdmin ? ' • Repunch ready' : ''}
                            </Text>
                          </View>
                        ) : customer.code ? (
                          <Text variant="labelSmall" style={styles.codeText}>
                            Code #{customer.code}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.cardFooter}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          openGoogleMaps(customer);
                        }}
                        hitSlop={6}
                        style={({ pressed }) => [styles.mapButton, pressed && styles.btnPressed]}
                      >
                        <MaterialCommunityIcons
                          name="google-maps"
                          size={15}
                          color={fieldlyColors.charcoal}
                        />
                        <Text variant="labelSmall" style={styles.mapButtonText}>
                          Google Maps
                        </Text>
                      </Pressable>

                      {isAdmin ? (
                        isVisited ? (
                          <Pressable
                            disabled={isBusyRepunch}
                            onPress={() => void handleToggleRepunch(item)}
                            style={({ pressed }) => [
                              styles.punchPill,
                              allowRevisit ? styles.cancelRepunchPill : styles.repunchPill,
                              pressed && styles.btnPressed,
                            ]}
                          >
                            {isBusyRepunch ? (
                              <ActivityIndicator
                                size={13}
                                color={
                                  allowRevisit ? fieldlyColors.error : fieldlyColors.primaryBright
                                }
                              />
                            ) : (
                              <>
                                <MaterialCommunityIcons
                                  name={allowRevisit ? 'close-circle-outline' : 'refresh'}
                                  size={14}
                                  color={
                                    allowRevisit ? fieldlyColors.error : fieldlyColors.primaryBright
                                  }
                                />
                                <Text
                                  variant="labelSmall"
                                  style={
                                    allowRevisit ? styles.cancelRepunchText : styles.repunchPillText
                                  }
                                >
                                  {allowRevisit ? 'Cancel' : 'Repunch'}
                                </Text>
                              </>
                            )}
                          </Pressable>
                        ) : (
                          <StatusPill label="PENDING" tone="neutral" />
                        )
                      ) : (
                        <View
                          style={[
                            styles.punchPill,
                            isVisited ? styles.punchPillVisited : styles.punchPillActive,
                          ]}
                        >
                          <Text
                            variant="labelSmall"
                            style={[
                              styles.punchPillText,
                              isVisited ? styles.punchPillTextVisited : styles.punchPillTextActive,
                            ]}
                          >
                            {isVisited ? 'View Visit' : 'Punch IN'}
                          </Text>
                          <MaterialCommunityIcons
                            name="arrow-right"
                            size={14}
                            color={isVisited ? fieldlyColors.charcoal : fieldlyColors.onPrimaryDark}
                          />
                        </View>
                      )}
                    </View>
                  </Surface>
                );

                return (
                  <FadeSlideIn delay={Math.min(index * 24, 150)}>
                    {isAdmin ? (
                      cardContent
                    ) : (
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/customers/[id]', params: { id: customer.id } })
                        }
                        style={({ pressed }) => [
                          styles.cardPressable,
                          pressed && styles.cardPressed,
                        ]}
                      >
                        {cardContent}
                      </Pressable>
                    )}
                  </FadeSlideIn>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <View style={styles.emptyIconOuter}>
                    <View style={styles.emptyIconInner}>
                      <MaterialCommunityIcons
                        name={isAdmin ? 'account-clock-outline' : 'map-search-outline'}
                        size={34}
                        color={fieldlyColors.primaryDark}
                      />
                    </View>
                  </View>
                  <Text variant="titleMedium" style={styles.emptyTitle}>
                    {isAdmin
                      ? selectedEmployee
                        ? `No activity for ${selectedEmployee.full_name} today`
                        : 'No active employees yet'
                      : 'Your day is clear'}
                  </Text>
                  <Text variant="bodySmall" style={styles.emptySubtitle}>
                    {isAdmin
                      ? selectedEmployee
                        ? 'Assign stops in Admin → Daily Planned Routes to see them here.'
                        : 'Add an employee in Admin → Employees & Admins.'
                      : 'Admin-assigned stops appear here automatically. Tap below to search any customer and record a visit.'}
                  </Text>
                  {!isAdmin ? (
                    <Button
                      mode="contained"
                      icon="magnify"
                      buttonColor={fieldlyColors.primaryBright}
                      textColor={fieldlyColors.onPrimaryDark}
                      onPress={() => router.push('/customers/search')}
                      contentStyle={styles.emptyCtaContent}
                      style={styles.emptyCta}
                      labelStyle={styles.emptyCtaLabel}
                    >
                      Search Customers
                    </Button>
                  ) : null}
                </View>
              }
            />
          )}
          <View pointerEvents="none" style={styles.sheetTopFade}>
            {[0.96, 0.84, 0.7, 0.54, 0.38, 0.24, 0.12, 0.04].map((alpha, idx) => (
              <View
                key={idx}
                style={[
                  styles.bottomFadeSlice,
                  { backgroundColor: `rgba(245, 245, 244, ${alpha})` },
                ]}
              />
            ))}
          </View>
          <View pointerEvents="none" style={styles.sheetBottomFade}>
            {[0.06, 0.16, 0.28, 0.42, 0.56, 0.7, 0.82, 0.94].map((alpha, idx) => (
              <View
                key={idx}
                style={[
                  styles.bottomFadeSlice,
                  { backgroundColor: `rgba(245, 245, 244, ${alpha})` },
                ]}
              />
            ))}
          </View>
        </View>
      </View>

      <FieldlyAlert
        visible={resetConfirmVisible}
        tone="danger"
        title="Reset Today's Data?"
        message={`This will permanently delete today's visits, GPS attendance records, and planned stops from the database for ${selectedEmployee?.full_name || 'this employee'}.`}
        confirmLabel="Reset"
        cancelLabel="Cancel"
        onCancel={() => setResetConfirmVisible(false)}
        onClose={() => void handleConfirmResetToday()}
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
    backgroundColor: fieldlyColors.charcoal,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: fieldlyColors.background,
    gap: 10,
  },
  loadingText: {
    color: fieldlyColors.textMuted,
  },
  inlineLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 10,
  },
  adminTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconDisabled: {
    opacity: 0.45,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileIconBtn: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  headerIconPressed: {
    opacity: 0.72,
  },
  heroWrap: {
    backgroundColor: fieldlyColors.charcoal,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 18,
    gap: 12,
  },
  adminTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  adminEmployeesScrollWrap: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  chipRightFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 34,
    flexDirection: 'row',
  },
  chipFadeSlice: {
    flex: 1,
  },
  listWrap: {
    flex: 1,
    position: 'relative',
  },
  sheetTopFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 22,
    flexDirection: 'column',
  },
  sheetBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 36,
    flexDirection: 'column',
  },
  bottomFadeSlice: {
    flex: 1,
  },
  noEmployeeText: {
    color: fieldlyColors.onCharcoalMuted,
  },
  employeeChipRow: {
    gap: 8,
    paddingRight: 28,
  },
  employeeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#232327',
    borderWidth: 1,
    borderColor: '#323238',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  employeeChipActive: {
    backgroundColor: fieldlyColors.primaryBright,
    borderColor: fieldlyColors.primaryBright,
  },
  employeeChipText: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '700',
  },
  employeeChipTextActive: {
    color: fieldlyColors.onPrimaryDark,
  },
  statCardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statPill: {
    flex: 1,
    backgroundColor: '#232327',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: '#323238',
    gap: 2,
  },
  statPillFeatured: {
    borderColor: 'rgba(245, 158, 11, 0.42)',
    backgroundColor: '#27231C',
  },
  statTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  amberDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: fieldlyColors.primaryBright,
  },
  statLabel: {
    color: fieldlyColors.onCharcoalMuted,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  statValueAmber: {
    color: fieldlyColors.primaryBright,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statValueLight: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressSection: {
    gap: 6,
  },
  progressBar: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#2F2F35',
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressMetaText: {
    color: fieldlyColors.onCharcoalMuted,
    fontWeight: '600',
  },
  progressMetaPct: {
    color: '#D6D3D1',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sheetContainer: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontWeight: '800',
    color: fieldlyColors.text,
    letterSpacing: 0.1,
  },
  countChip: {
    backgroundColor: fieldlyColors.surfaceVariant,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  countChipText: {
    color: fieldlyColors.textMuted,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
    padding: 12,
    borderRadius: 12,
    backgroundColor: fieldlyColors.errorBg,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
  },
  errorBoxAdminTop: {
    marginTop: 14,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 32,
    gap: 12,
    flexGrow: 1,
  },
  listContentAdmin: {
    paddingTop: 16,
    paddingBottom: 32,
  },
  cardPressable: {
    borderRadius: 18,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.988 }],
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECE9E6',
    gap: 12,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  cardMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPlanned: {
    backgroundColor: fieldlyColors.successBg,
    borderWidth: 1,
    borderColor: fieldlyColors.successBorder,
  },
  avatarVisited: {
    backgroundColor: fieldlyColors.successBg,
    borderWidth: 1,
    borderColor: fieldlyColors.successBorder,
  },
  avatarSeqText: {
    color: fieldlyColors.success,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  removePlannedBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: fieldlyColors.surfaceVariant,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  customerName: {
    flex: 1,
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  addressText: {
    color: fieldlyColors.textMuted,
  },
  codeText: {
    color: fieldlyColors.textSubtle,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  visitedTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  visitedTimeText: {
    color: fieldlyColors.success,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F1EE',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3F0',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  btnPressed: {
    opacity: 0.72,
  },
  mapButtonText: {
    color: fieldlyColors.charcoal,
    fontWeight: '700',
  },
  punchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  punchPillActive: {
    backgroundColor: fieldlyColors.primaryBright,
  },
  punchPillVisited: {
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  repunchPill: {
    backgroundColor: fieldlyColors.charcoal,
  },
  cancelRepunchPill: {
    backgroundColor: fieldlyColors.errorBg,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
  },
  punchPillText: {
    fontWeight: '800',
  },
  punchPillTextActive: {
    color: fieldlyColors.onPrimaryDark,
  },
  punchPillTextVisited: {
    color: fieldlyColors.charcoal,
  },
  repunchPillText: {
    color: fieldlyColors.primaryBright,
    fontWeight: '800',
  },
  cancelRepunchText: {
    color: fieldlyColors.error,
    fontWeight: '800',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
    paddingVertical: 48,
    gap: 10,
  },
  emptyIconOuter: {
    width: 84,
    height: 84,
    borderRadius: 28,
    backgroundColor: fieldlyColors.primaryContainer,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  emptyIconInner: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: {
    color: fieldlyColors.text,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCta: {
    marginTop: 10,
    borderRadius: 999,
  },
  emptyCtaContent: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  emptyCtaLabel: {
    fontWeight: '800',
  },
});
