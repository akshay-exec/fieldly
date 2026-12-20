import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Chip,
  IconButton,
  Searchbar,
  Surface,
  Text,
} from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  addDailyAssignmentAsAdmin,
  listAllCustomersForAdmin,
  listDailyAssignmentsForAdmin,
  listProfilesForAdmin,
  removeDailyAssignmentAsAdmin,
  setDailyAssignmentRevisitAsAdmin,
  swapDailyAssignmentOrderAsAdmin,
} from '@/services/admin';
import type { CustomerRecord, DailyAssignmentRecord, ProfileRecord } from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';
import { PLANNED_DAILY_CUSTOMER_TARGET } from '../../../packages/shared/src/constants';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function AdminRoutesScreen() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => getTodayDateInTimezone(timeZone));
  const [assignments, setAssignments] = useState<DailyAssignmentRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Initial load of active users & active customers.
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      try {
        const [profileList, customerList] = await Promise.all([
          listProfilesForAdmin(),
          listAllCustomersForAdmin(),
        ]);
        if (!active) return;

        const activeProfiles = profileList.filter((p) => p.is_active);
        setProfiles(activeProfiles);
        setCustomers(customerList.filter((c) => c.is_active));

        // Prefer first regular employee; fall back to first active profile.
        const defaultUser =
          activeProfiles.find((p) => p.role === 'employee') ?? activeProfiles[0] ?? null;
        setSelectedEmployeeId((prev) => prev ?? defaultUser?.id ?? null);
        setErrorMessage(null);
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load route data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const reloadAssignments = useCallback(async () => {
    if (!isAdmin || !selectedEmployeeId) return;
    try {
      const rows = await listDailyAssignmentsForAdmin(selectedEmployeeId, selectedDate);
      setAssignments(rows);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load assignments.');
    }
  }, [isAdmin, selectedEmployeeId, selectedDate]);

  useEffect(() => {
    if (!isAdmin || !selectedEmployeeId) return;
    let active = true;
    async function run() {
      try {
        const rows = await listDailyAssignmentsForAdmin(selectedEmployeeId!, selectedDate);
        if (active) {
          setAssignments(rows);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load assignments.');
        }
      }
    }
    void run();
    return () => {
      active = false;
    };
  }, [isAdmin, selectedEmployeeId, selectedDate]);

  const customerById = useMemo(() => {
    const map = new Map<string, CustomerRecord>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const assignedCustomerIds = useMemo(
    () => new Set(assignments.map((a) => a.customer_id)),
    [assignments],
  );

  const availableCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (assignedCustomerIds.has(c.id)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code?.toLowerCase().includes(q) ?? false) ||
        (c.address?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [customers, assignedCustomerIds, search]);

  async function handleAddStop(customerId: string) {
    if (!selectedEmployeeId) return;
    setBusyId(customerId);
    setErrorMessage(null);
    try {
      const nextOrder =
        assignments.reduce((max, row) => Math.max(max, row.sequence_order ?? 0), 0) + 1;
      await addDailyAssignmentAsAdmin({
        employeeId: selectedEmployeeId,
        customerId,
        assignmentDate: selectedDate,
        sequenceOrder: nextOrder,
      });
      await reloadAssignments();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to add stop.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveStop(assignmentId: string) {
    setBusyId(assignmentId);
    setErrorMessage(null);
    try {
      await removeDailyAssignmentAsAdmin(assignmentId);
      await reloadAssignments();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove stop.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRevisit(assignment: DailyAssignmentRecord) {
    setBusyId(assignment.id);
    setErrorMessage(null);
    try {
      await setDailyAssignmentRevisitAsAdmin(assignment.id, !assignment.allow_revisit);
      await reloadAssignments();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update re-visit setting.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveStop(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= assignments.length) return;

    const current = assignments[index];
    const target = assignments[targetIndex];
    const currentOrder = current.sequence_order ?? index + 1;
    const targetOrder = target.sequence_order ?? targetIndex + 1;

    setBusyId(current.id);
    setErrorMessage(null);
    try {
      await swapDailyAssignmentOrderAsAdmin(
        { id: current.id, sequenceOrder: targetOrder },
        { id: target.id, sequenceOrder: currentOrder },
      );
      await reloadAssignments();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reorder stops.');
    } finally {
      setBusyId(null);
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

  const todayIso = getTodayDateInTimezone(timeZone);

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Surface style={styles.card} elevation={0}>
        <Text variant="titleSmall" style={styles.sectionLabel}>
          1. Select Employee
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {profiles.map((p) => {
            const selected = p.id === selectedEmployeeId;
            return (
              <Chip
                key={p.id}
                selected={selected}
                showSelectedCheck={false}
                onPress={() => setSelectedEmployeeId(p.id)}
                style={[styles.chip, selected && styles.chipSelected]}
                textStyle={selected ? styles.chipTextSelected : styles.chipText}
              >
                {p.full_name || 'User'} ({p.role})
              </Chip>
            );
          })}
        </ScrollView>

        <Text variant="titleSmall" style={[styles.sectionLabel, styles.spacedLabel]}>
          2. Route Date
        </Text>
        <View style={styles.dateRow}>
          <IconButton
            icon="chevron-left"
            mode="outlined"
            onPress={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
          />
          <View style={styles.dateCenter}>
            <Text variant="titleMedium" style={styles.dateText}>
              {selectedDate}
            </Text>
            {selectedDate !== todayIso ? (
              <Button compact onPress={() => setSelectedDate(todayIso)}>
                Jump to Today
              </Button>
            ) : (
              <Text variant="labelSmall" style={styles.todayTag}>
                Today
              </Text>
            )}
          </View>
          <IconButton
            icon="chevron-right"
            mode="outlined"
            onPress={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
          />
        </View>
      </Surface>

      {errorMessage ? (
        <View style={styles.errorBox}>
          <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
          <Text variant="bodySmall" style={styles.errorText}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <Surface style={styles.card} elevation={0}>
        <View style={styles.sectionHeader}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            Planned Stops
          </Text>
          <View style={styles.countBadge}>
            <Text variant="labelSmall" style={styles.countText}>
              {assignments.length} / {PLANNED_DAILY_CUSTOMER_TARGET}
            </Text>
          </View>
        </View>

        {assignments.length === 0 ? (
          <Text variant="bodySmall" style={styles.emptyText}>
            No stops assigned for this date yet. Add active customers below.
          </Text>
        ) : (
          <View style={styles.stopList}>
            {assignments.map((row, index) => {
              const customer = customerById.get(row.customer_id);
              const isBusy = busyId === row.id;

              return (
                <View key={row.id} style={styles.stopRow}>
                  <View style={styles.stopNumber}>
                    <Text variant="labelMedium" style={styles.stopNumberText}>
                      {index + 1}
                    </Text>
                  </View>
                  <View style={styles.stopInfo}>
                    <Text variant="bodyMedium" style={styles.stopName} numberOfLines={1}>
                      {customer?.name ?? 'Customer'}
                    </Text>
                    {row.allow_revisit ? (
                      <Text variant="labelSmall" style={styles.revisitActiveLabel}>
                        Re-visit allowed
                      </Text>
                    ) : customer?.address ? (
                      <Text variant="bodySmall" style={styles.stopAddress} numberOfLines={1}>
                        {customer.address}
                      </Text>
                    ) : null}
                  </View>
                  <IconButton
                    icon={row.allow_revisit ? 'refresh-circle' : 'refresh'}
                    size={20}
                    iconColor={row.allow_revisit ? fieldlyColors.primary : fieldlyColors.textSubtle}
                    disabled={isBusy}
                    accessibilityLabel="Toggle allow re-visit"
                    onPress={() => void handleToggleRevisit(row)}
                  />
                  <IconButton
                    icon="arrow-up"
                    size={18}
                    disabled={index === 0 || isBusy}
                    onPress={() => void handleMoveStop(index, -1)}
                  />
                  <IconButton
                    icon="arrow-down"
                    size={18}
                    disabled={index === assignments.length - 1 || isBusy}
                    onPress={() => void handleMoveStop(index, 1)}
                  />
                  <IconButton
                    icon="close-circle-outline"
                    size={20}
                    iconColor={fieldlyColors.error}
                    disabled={isBusy}
                    onPress={() => void handleRemoveStop(row.id)}
                  />
                </View>
              );
            })}
          </View>
        )}
      </Surface>

      <Surface style={styles.card} elevation={0}>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          Add Customers to Route
        </Text>
        <Searchbar
          placeholder="Search active customers"
          value={search}
          onChangeText={setSearch}
          style={styles.searchbar}
          inputStyle={styles.searchInput}
          elevation={0}
        />

        {availableCustomers.length === 0 ? (
          <Text variant="bodySmall" style={styles.emptyText}>
            {customers.length === 0
              ? 'No active customers exist yet.'
              : 'All matching active customers are already on this route.'}
          </Text>
        ) : (
          <View style={styles.availableList}>
            {availableCustomers.map((c) => (
              <View key={c.id} style={styles.availableRow}>
                <View style={styles.stopInfo}>
                  <Text variant="bodyMedium" style={styles.stopName} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text variant="bodySmall" style={styles.stopAddress} numberOfLines={1}>
                    {c.address?.trim() || `${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)}`}
                  </Text>
                </View>
                <Button
                  mode="contained-tonal"
                  compact
                  icon="plus"
                  loading={busyId === c.id}
                  disabled={busyId !== null || !selectedEmployeeId}
                  onPress={() => void handleAddStop(c.id)}
                >
                  Add
                </Button>
              </View>
            ))}
          </View>
        )}
      </Surface>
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
    backgroundColor: fieldlyColors.background,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  sectionLabel: {
    color: fieldlyColors.textMuted,
    fontWeight: '600',
    marginBottom: 8,
  },
  spacedLabel: {
    marginTop: 14,
  },
  chipRow: {
    gap: 8,
    paddingBottom: 2,
  },
  chip: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 20,
  },
  chipSelected: {
    backgroundColor: fieldlyColors.charcoal,
  },
  chipText: {
    color: fieldlyColors.textMuted,
  },
  chipTextSelected: {
    color: fieldlyColors.primaryBright,
    fontWeight: '700',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateCenter: {
    alignItems: 'center',
  },
  dateText: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  todayTag: {
    color: fieldlyColors.primary,
    fontWeight: '600',
    marginTop: 2,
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
  sectionHeader: {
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
    backgroundColor: fieldlyColors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  countText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '700',
  },
  emptyText: {
    color: fieldlyColors.textSubtle,
    paddingVertical: 6,
  },
  stopList: {
    gap: 6,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 12,
    paddingLeft: 10,
    paddingVertical: 4,
  },
  stopNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: fieldlyColors.charcoal,
    borderWidth: 1.5,
    borderColor: fieldlyColors.primaryBright,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  stopNumberText: {
    color: fieldlyColors.primaryBright,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  stopInfo: {
    flex: 1,
  },
  stopName: {
    fontWeight: '600',
    color: fieldlyColors.text,
  },
  stopAddress: {
    color: fieldlyColors.textSubtle,
  },
  revisitActiveLabel: {
    color: fieldlyColors.primaryDark,
    fontWeight: '700',
  },
  searchbar: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: {
    minHeight: 0,
    fontSize: 14,
  },
  availableList: {
    gap: 8,
  },
  availableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: fieldlyColors.surfaceVariant,
  },
});
