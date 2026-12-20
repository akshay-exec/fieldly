import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Searchbar, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FadeSlideIn } from '@/components/ui';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  addDailyAssignmentAsAdmin,
  getNextSequenceOrderForEmployeeDate,
  listCustomerAssignmentsForDateAsAdmin,
  listProfilesForAdmin,
  removeDailyAssignmentAsAdmin,
} from '@/services/admin';
import { fetchActiveCustomers } from '@/services/customers';
import type { CustomerRecord, ProfileRecord } from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';

export default function SearchAllCustomersScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const timeZone = profile?.timezone;

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Admin "Plan for Employee" popup state
  const [planCustomer, setPlanCustomer] = useState<CustomerRecord | null>(null);
  const [employees, setEmployees] = useState<ProfileRecord[]>([]);
  const [assignedByEmployee, setAssignedByEmployee] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [planLoading, setPlanLoading] = useState(false);
  const [planBusyEmployeeId, setPlanBusyEmployeeId] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const customerList = await fetchActiveCustomers();
      setCustomers(customerList);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load customers.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function run() {
        await loadAll();
        if (active) setLoading(false);
      }
      void run();
      return () => {
        active = false;
      };
    }, [loadAll]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  const openDirections = useCallback((customer: CustomerRecord) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${customer.latitude},${customer.longitude}`;
    void Linking.openURL(url).catch(() => {
      setErrorMessage('Unable to open Google Maps on this device.');
    });
  }, []);

  const openPlanModal = useCallback(
    async (customer: CustomerRecord) => {
      const today = getTodayDateInTimezone(timeZone);
      setPlanCustomer(customer);
      setPlanError(null);
      setPlanLoading(true);
      try {
        const [allProfiles, existing] = await Promise.all([
          listProfilesForAdmin(),
          listCustomerAssignmentsForDateAsAdmin(customer.id, today),
        ]);
        const activeEmployees = allProfiles.filter((p) => p.is_active && p.role === 'employee');
        const map = new Map<string, string>();
        for (const row of existing) {
          map.set(row.employee_id, row.id);
        }
        setEmployees(activeEmployees);
        setAssignedByEmployee(map);
      } catch (err) {
        setPlanError(err instanceof Error ? err.message : 'Unable to load employees.');
      } finally {
        setPlanLoading(false);
      }
    },
    [timeZone],
  );

  const closePlanModal = useCallback(() => {
    if (planBusyEmployeeId !== null) return;
    setPlanCustomer(null);
    setPlanError(null);
  }, [planBusyEmployeeId]);

  const handleToggleEmployeePlan = useCallback(
    async (employee: ProfileRecord) => {
      if (!planCustomer || planBusyEmployeeId !== null) return;
      const today = getTodayDateInTimezone(timeZone);
      const existingAssignmentId = assignedByEmployee.get(employee.id);
      setPlanBusyEmployeeId(employee.id);
      setPlanError(null);

      try {
        if (existingAssignmentId) {
          await removeDailyAssignmentAsAdmin(existingAssignmentId);
          setAssignedByEmployee((prev) => {
            const next = new Map(prev);
            next.delete(employee.id);
            return next;
          });
        } else {
          const nextSeq = await getNextSequenceOrderForEmployeeDate(employee.id, today);
          const created = await addDailyAssignmentAsAdmin({
            employeeId: employee.id,
            customerId: planCustomer.id,
            assignmentDate: today,
            sequenceOrder: nextSeq,
          });
          setAssignedByEmployee((prev) => {
            const next = new Map(prev);
            next.set(employee.id, created.id);
            return next;
          });
        }
      } catch (err) {
        setPlanError(err instanceof Error ? err.message : 'Unable to update today plan.');
      } finally {
        setPlanBusyEmployeeId(null);
      }
    },
    [planCustomer, planBusyEmployeeId, assignedByEmployee, timeZone],
  );

  const handleCustomerPress = useCallback(
    (customer: CustomerRecord) => {
      if (isAdmin) {
        void openPlanModal(customer);
        return;
      }
      router.push({ pathname: '/customers/[id]', params: { id: customer.id } });
    },
    [isAdmin, openPlanModal, router],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.code?.toLowerCase().includes(q) ?? false) ||
        (c.address?.toLowerCase().includes(q) ?? false),
    );
  }, [customers, searchQuery]);

  if (loading && customers.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.searchHeader}>
        <Searchbar
          placeholder="Search customer, code, or area"
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoFocus
          style={styles.searchbar}
          inputStyle={styles.searchInput}
          iconColor={fieldlyColors.textMuted}
          elevation={0}
        />
      </View>

      <View style={styles.sheetContainer}>
        <View style={styles.sectionHeader}>
          <Text variant="labelLarge" style={styles.sectionTitle}>
            {isAdmin ? 'Tap a Customer to Plan Today' : 'All Customers'}
          </Text>
          <Text variant="labelSmall" style={styles.countText}>
            {filtered.length} of {customers.length}
          </Text>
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
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={fieldlyColors.primary}
            />
          }
          renderItem={({ item, index }) => (
            <FadeSlideIn delay={Math.min(index * 16, 110)}>
              <Pressable
                onPress={() => handleCustomerPress(item)}
                style={({ pressed }) => [styles.cardPressable, pressed && styles.cardPressed]}
              >
                <Surface style={styles.card} elevation={1}>
                  <View style={styles.avatar}>
                    <MaterialCommunityIcons
                      name="store-outline"
                      size={20}
                      color={fieldlyColors.textMuted}
                    />
                  </View>

                  <View style={styles.cardBody}>
                    <Text variant="titleMedium" style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text variant="bodySmall" style={styles.address} numberOfLines={2}>
                      {item.address?.trim() ||
                        `${item.latitude.toFixed(5)}, ${item.longitude.toFixed(5)}`}
                    </Text>
                    {item.code ? (
                      <Text variant="labelSmall" style={styles.code}>
                        Code #{item.code}
                      </Text>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      openDirections(item);
                    }}
                    hitSlop={8}
                    accessibilityLabel={`Open location for ${item.name}`}
                    style={({ pressed }) => [
                      styles.locationBtn,
                      pressed && styles.locationBtnPressed,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="map-marker-outline"
                      size={21}
                      color={fieldlyColors.primaryDark}
                    />
                  </Pressable>
                </Surface>
              </Pressable>
            </FadeSlideIn>
          )}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text variant="titleMedium" style={styles.emptyTitle}>
                No matching customers
              </Text>
              <Text variant="bodySmall" style={styles.emptySubtitle}>
                Try a different name, code, or area.
              </Text>
            </View>
          }
        />
      </View>

      {/* Admin Plan Customer Modal */}
      <Modal
        visible={isAdmin && planCustomer !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closePlanModal}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closePlanModal} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <Text variant="titleMedium" style={styles.modalTitle} numberOfLines={1}>
                  {planCustomer?.name ?? 'Plan Customer'}
                </Text>
                <Text variant="bodySmall" style={styles.modalSubtitle} numberOfLines={1}>
                  Add to today&apos;s plan for employees
                </Text>
              </View>
              <Pressable
                onPress={closePlanModal}
                hitSlop={8}
                accessibilityLabel="Close employee list"
                style={({ pressed }) => [styles.modalCloseBtn, pressed && styles.cardPressed]}
              >
                <MaterialCommunityIcons name="close" size={18} color={fieldlyColors.onCharcoal} />
              </Pressable>
            </View>

            {planError ? (
              <View style={styles.modalErrorBox}>
                <MaterialCommunityIcons name="alert-circle" size={16} color="#FCA5A5" />
                <Text variant="bodySmall" style={styles.modalErrorText}>
                  {planError}
                </Text>
              </View>
            ) : null}

            {planLoading ? (
              <View style={styles.modalLoading}>
                <ActivityIndicator size="small" color={fieldlyColors.primaryBright} />
                <Text variant="bodySmall" style={styles.modalSubtitle}>
                  Loading employees...
                </Text>
              </View>
            ) : employees.length === 0 ? (
              <View style={styles.modalEmpty}>
                <Text variant="bodyMedium" style={styles.modalEmptyText}>
                  No active employees found.
                </Text>
              </View>
            ) : (
              <ScrollView
                style={styles.modalList}
                contentContainerStyle={styles.modalListContent}
                showsVerticalScrollIndicator={false}
              >
                {employees.map((emp) => {
                  const isAssigned = assignedByEmployee.has(emp.id);
                  const isBusy = planBusyEmployeeId === emp.id;
                  return (
                    <Pressable
                      key={emp.id}
                      disabled={isBusy}
                      onPress={() => void handleToggleEmployeePlan(emp)}
                      style={({ pressed }) => [
                        styles.empRow,
                        isAssigned && styles.empRowActive,
                        pressed && styles.cardPressed,
                      ]}
                    >
                      <View style={[styles.empAvatar, isAssigned && styles.empAvatarActive]}>
                        <MaterialCommunityIcons
                          name={isAssigned ? 'account-check-outline' : 'account-outline'}
                          size={19}
                          color={
                            isAssigned ? fieldlyColors.onPrimaryDark : fieldlyColors.onCharcoalMuted
                          }
                        />
                      </View>
                      <View style={styles.empInfo}>
                        <Text variant="bodyMedium" style={styles.empName} numberOfLines={1}>
                          {emp.full_name || 'Employee'}
                        </Text>
                        <Text variant="labelSmall" style={styles.empStatus}>
                          {isAssigned ? 'Added to today plan' : 'Tap to add'}
                        </Text>
                      </View>
                      {isBusy ? (
                        <ActivityIndicator size={16} color={fieldlyColors.primaryBright} />
                      ) : isAssigned ? (
                        <View style={styles.plannedChip}>
                          <MaterialCommunityIcons
                            name="check"
                            size={14}
                            color={fieldlyColors.onPrimaryDark}
                          />
                          <Text variant="labelSmall" style={styles.plannedChipText}>
                            Planned
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.addChip}>
                          <MaterialCommunityIcons
                            name="plus"
                            size={14}
                            color={fieldlyColors.primaryBright}
                          />
                          <Text variant="labelSmall" style={styles.addChipText}>
                            Add
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <Pressable
              onPress={closePlanModal}
              style={({ pressed }) => [styles.modalDoneBtn, pressed && styles.cardPressed]}
            >
              <Text variant="labelLarge" style={styles.modalDoneText}>
                Done
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  },
  searchHeader: {
    backgroundColor: fieldlyColors.charcoal,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 16,
  },
  searchbar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    height: 46,
  },
  searchInput: {
    minHeight: 0,
    fontSize: 15,
    color: fieldlyColors.text,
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 6,
  },
  sectionTitle: {
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  countText: {
    color: fieldlyColors.textSubtle,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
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
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 10,
    flexGrow: 1,
  },
  cardPressable: {
    borderRadius: 18,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.988 }],
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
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
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: fieldlyColors.surfaceVariant,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  address: {
    color: fieldlyColors.textMuted,
  },
  code: {
    color: fieldlyColors.textSubtle,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  locationBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: fieldlyColors.primaryContainer,
    borderWidth: 1,
    borderColor: fieldlyColors.warningBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationBtnPressed: {
    opacity: 0.72,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 56,
    gap: 6,
  },
  emptyTitle: {
    color: fieldlyColors.text,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 12, 14, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '75%',
    backgroundColor: fieldlyColors.charcoal,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalTitleWrap: {
    flex: 1,
    gap: 2,
  },
  modalTitle: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '800',
  },
  modalSubtitle: {
    color: fieldlyColors.onCharcoalMuted,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: fieldlyColors.charcoalElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  modalErrorText: {
    flex: 1,
    color: '#FECACA',
  },
  modalLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    gap: 10,
  },
  modalEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  modalEmptyText: {
    color: fieldlyColors.onCharcoalMuted,
  },
  modalList: {
    maxHeight: 320,
  },
  modalListContent: {
    gap: 8,
  },
  empRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  empRowActive: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
  },
  empAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.07)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  empAvatarActive: {
    backgroundColor: fieldlyColors.primaryBright,
  },
  empInfo: {
    flex: 1,
    gap: 1,
  },
  empName: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '700',
  },
  empStatus: {
    color: fieldlyColors.onCharcoalMuted,
  },
  plannedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: fieldlyColors.primaryBright,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  plannedChipText: {
    color: fieldlyColors.onPrimaryDark,
    fontWeight: '800',
  },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addChipText: {
    color: fieldlyColors.primaryBright,
    fontWeight: '800',
  },
  modalDoneBtn: {
    backgroundColor: fieldlyColors.primaryBright,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  modalDoneText: {
    color: fieldlyColors.onPrimaryDark,
    fontWeight: '800',
  },
});
