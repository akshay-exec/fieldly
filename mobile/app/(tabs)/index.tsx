import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Chip, Searchbar, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { fetchActiveCustomers, fetchTodayPlannedCustomerIds } from '@/services/customers';
import type { CustomerRecord } from '@/types';
import { formatMeters } from '@/utils/format';

type FilterMode = 'all' | 'planned';

export default function CustomersScreen() {
  const router = useRouter();
  const { session, profile } = useAuth();

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [plannedMap, setPlannedMap] = useState<Map<string, number | null>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const userId = session?.user.id ?? null;
  const timeZone = profile?.timezone;

  const loadData = useCallback(async () => {
    if (!userId) return;

    setErrorMessage(null);
    try {
      const [customerList, planned] = await Promise.all([
        fetchActiveCustomers(),
        fetchTodayPlannedCustomerIds(userId, timeZone),
      ]);
      setCustomers(customerList);
      setPlannedMap(planned);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load customers.');
    }
  }, [userId, timeZone]);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      await loadData();
      if (active) setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const filteredCustomers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return customers
      .filter((customer) => {
        if (filterMode === 'planned' && !plannedMap.has(customer.id)) {
          return false;
        }
        if (!query) return true;
        return (
          customer.name.toLowerCase().includes(query) ||
          (customer.code?.toLowerCase().includes(query) ?? false) ||
          (customer.address?.toLowerCase().includes(query) ?? false)
        );
      })
      .sort((a, b) => {
        const aPlanned = plannedMap.has(a.id);
        const bPlanned = plannedMap.has(b.id);
        if (aPlanned !== bPlanned) return aPlanned ? -1 : 1;
        if (aPlanned && bPlanned) {
          const seqA = plannedMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
          const seqB = plannedMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
          if (seqA !== seqB) return seqA - seqB;
        }
        return a.name.localeCompare(b.name);
      });
  }, [customers, searchQuery, filterMode, plannedMap]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
        <Text variant="bodyMedium" style={styles.loadingText}>
          Loading customers...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerControls}>
        <Searchbar
          placeholder="Search customer, code, or place"
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={styles.searchbar}
          inputStyle={styles.searchInput}
          elevation={0}
        />

        <View style={styles.filterRow}>
          <Chip
            selected={filterMode === 'all'}
            onPress={() => setFilterMode('all')}
            showSelectedCheck={false}
            style={[styles.chip, filterMode === 'all' && styles.chipSelected]}
            textStyle={filterMode === 'all' ? styles.chipTextSelected : styles.chipText}
          >
            All ({customers.length})
          </Chip>
          <Chip
            selected={filterMode === 'planned'}
            onPress={() => setFilterMode('planned')}
            showSelectedCheck={false}
            icon="calendar-check-outline"
            style={[styles.chip, filterMode === 'planned' && styles.chipSelected]}
            textStyle={filterMode === 'planned' ? styles.chipTextSelected : styles.chipText}
          >
            Planned Today ({plannedMap.size})
          </Chip>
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
        data={filteredCustomers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={fieldlyColors.primary}
          />
        }
        renderItem={({ item }) => {
          const isPlanned = plannedMap.has(item.id);
          const sequence = plannedMap.get(item.id);

          return (
            <Pressable
              onPress={() => router.push({ pathname: '/customers/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.cardPressable, pressed && styles.cardPressed]}
            >
              <Surface style={styles.customerCard} elevation={0}>
                <View style={styles.cardTopRow}>
                  <View style={styles.cardTitleBlock}>
                    <Text variant="titleMedium" style={styles.customerName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.code ? (
                      <Text variant="labelSmall" style={styles.customerCode}>
                        Code: {item.code}
                      </Text>
                    ) : null}
                  </View>

                  {isPlanned ? (
                    <View style={styles.plannedBadge}>
                      <Text variant="labelSmall" style={styles.plannedBadgeText}>
                        {sequence ? `Stop #${sequence}` : 'Planned'}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.metaRow}>
                  <MaterialCommunityIcons
                    name="map-marker-outline"
                    size={16}
                    color={fieldlyColors.textSubtle}
                  />
                  <Text variant="bodySmall" style={styles.addressText} numberOfLines={2}>
                    {item.address?.trim() ||
                      `${item.latitude.toFixed(5)}, ${item.longitude.toFixed(5)}`}
                  </Text>
                </View>

                <View style={styles.cardFooter}>
                  <Text variant="labelSmall" style={styles.radiusText}>
                    Range: {formatMeters(item.geofence_radius_meters)}
                  </Text>
                  <View style={styles.ctaRow}>
                    <Text variant="labelMedium" style={styles.ctaText}>
                      Select to Punch IN
                    </Text>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={18}
                      color={fieldlyColors.primary}
                    />
                  </View>
                </View>
              </Surface>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <MaterialCommunityIcons
              name="store-search-outline"
              size={44}
              color={fieldlyColors.textSubtle}
            />
            <Text variant="titleMedium" style={styles.emptyTitle}>
              {customers.length === 0 ? 'No active customers yet' : 'No matching customers'}
            </Text>
            <Text variant="bodySmall" style={styles.emptySubtitle}>
              {customers.length === 0
                ? 'Ask your admin to add customer locations in Supabase or the Admin dashboard.'
                : 'Try clearing your search or switching the filter to All.'}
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
    gap: 10,
  },
  loadingText: {
    color: fieldlyColors.textMuted,
  },
  headerControls: {
    backgroundColor: fieldlyColors.surface,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: fieldlyColors.border,
  },
  searchbar: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 12,
    height: 46,
  },
  searchInput: {
    minHeight: 0,
    fontSize: 15,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  chip: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 20,
  },
  chipSelected: {
    backgroundColor: fieldlyColors.primaryContainer,
  },
  chipText: {
    color: fieldlyColors.textMuted,
  },
  chipTextSelected: {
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
  cardPressable: {
    borderRadius: 14,
  },
  cardPressed: {
    opacity: 0.85,
  },
  customerCard: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTitleBlock: {
    flex: 1,
  },
  customerName: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  customerCode: {
    color: fieldlyColors.textSubtle,
    marginTop: 2,
  },
  plannedBadge: {
    backgroundColor: fieldlyColors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  plannedBadgeText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
  },
  addressText: {
    flex: 1,
    color: fieldlyColors.textMuted,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: fieldlyColors.surfaceVariant,
  },
  radiusText: {
    color: fieldlyColors.textSubtle,
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ctaText: {
    color: fieldlyColors.primary,
    fontWeight: '600',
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
    marginTop: 4,
  },
  emptySubtitle: {
    color: fieldlyColors.textMuted,
    textAlign: 'center',
  },
});
