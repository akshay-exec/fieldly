import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  ActivityIndicator,
  Button,
  Chip,
  FAB,
  IconButton,
  Searchbar,
  Surface,
  Text,
  TextInput,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FieldlyAlert, type FieldlyAlertTone } from '@/components/ui';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  createCustomerAsAdmin,
  deleteCustomerAsAdmin,
  listAllCustomersForAdmin,
  setCustomerActiveAsAdmin,
  updateCustomerAsAdmin,
} from '@/services/admin';
import { fetchAppSettings } from '@/services/attendance';
import { captureCurrentLocation } from '@/services/location';
import type { CustomerRecord } from '@/types';
import { formatMeters } from '@/utils/format';

type StatusFilter = 'all' | 'active' | 'inactive';

interface FormState {
  id: string | null;
  code: string;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  radius: string;
}

const emptyForm = (defaultRadius: number): FormState => ({
  id: null,
  code: '',
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  radius: String(defaultRadius),
});

export default function AdminCustomersScreen() {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [defaultRadius, setDefaultRadius] = useState(20);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(20));
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    visible: boolean;
    tone: FieldlyAlertTone;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: (() => Promise<void>) | null;
  }>({
    visible: false,
    tone: 'danger',
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    onConfirm: null,
  });

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [rows, settings] = await Promise.all([listAllCustomersForAdmin(), fetchAppSettings()]);
      setCustomers(rows);
      setDefaultRadius(settings.default_geofence_radius_meters);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load customers.');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      await loadData();
      if (active) setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === 'active' && !c.is_active) return false;
      if (filter === 'inactive' && c.is_active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code?.toLowerCase().includes(q) ?? false) ||
        (c.address?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [customers, search, filter]);

  function openCreate() {
    setModalError(null);
    setForm(emptyForm(defaultRadius));
    setModalVisible(true);
  }

  function openEdit(c: CustomerRecord) {
    setModalError(null);
    setForm({
      id: c.id,
      code: c.code ?? '',
      name: c.name,
      address: c.address ?? '',
      latitude: String(c.latitude),
      longitude: String(c.longitude),
      radius: String(c.geofence_radius_meters),
    });
    setModalVisible(true);
  }

  async function handleUsePhoneGps() {
    setModalError(null);
    setLocating(true);
    try {
      const reading = await captureCurrentLocation();
      setForm((prev) => ({
        ...prev,
        latitude: reading.latitude.toFixed(6),
        longitude: reading.longitude.toFixed(6),
      }));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to capture GPS location.');
    } finally {
      setLocating(false);
    }
  }

  async function handleOpenGoogleMaps() {
    setModalError(null);
    const lat = Number(form.latitude);
    const lon = Number(form.longitude);
    const hasCoords =
      form.latitude.trim() !== '' &&
      form.longitude.trim() !== '' &&
      !Number.isNaN(lat) &&
      !Number.isNaN(lon);

    let url = 'https://www.google.com/maps';
    if (hasCoords) {
      url = `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
    } else if (form.address.trim() || form.name.trim()) {
      const query = encodeURIComponent(form.address.trim() || form.name.trim());
      url = `https://www.google.com/maps/search/?api=1&query=${query}`;
    }

    try {
      await Linking.openURL(url);
    } catch {
      setModalError('Unable to open Google Maps on this device.');
    }
  }

  async function handleSave() {
    setModalError(null);
    const lat = Number(form.latitude);
    const lon = Number(form.longitude);
    const radius = form.id ? Number(form.radius) : defaultRadius;

    if (!form.name.trim()) {
      setModalError('Customer name is required.');
      return;
    }
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      setModalError('Latitude must be between -90 and 90.');
      return;
    }
    if (Number.isNaN(lon) || lon < -180 || lon > 180) {
      setModalError('Longitude must be between -180 and 180.');
      return;
    }
    if (Number.isNaN(radius) || radius <= 0) {
      setModalError('Allowed distance must be greater than 0 meters.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: form.code,
        name: form.name,
        address: form.address,
        latitude: lat,
        longitude: lon,
        geofence_radius_meters: radius,
      };
      if (form.id) {
        await updateCustomerAsAdmin(form.id, payload);
      } else {
        await createCustomerAsAdmin(payload);
      }
      setModalVisible(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  }

  function confirmToggleActive(c: CustomerRecord) {
    setConfirmState({
      visible: true,
      tone: c.is_active ? 'danger' : 'success',
      title: c.is_active ? 'Deactivate customer?' : 'Reactivate customer?',
      message: c.is_active
        ? `Employees will no longer be able to punch in at "${c.name}".`
        : `"${c.name}" will appear in the employee customer list again.`,
      confirmLabel: c.is_active ? 'Deactivate' : 'Reactivate',
      onConfirm: async () => {
        try {
          await setCustomerActiveAsAdmin(c.id, !c.is_active);
          await loadData();
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to update customer status.');
        }
      },
    });
  }

  function confirmDelete(c: CustomerRecord) {
    setConfirmState({
      visible: true,
      tone: 'danger',
      title: 'Delete customer?',
      message: `Permanently delete "${c.name}"? Customers with past visits cannot be deleted—deactivate them instead.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        try {
          await deleteCustomerAsAdmin(c.id);
          await loadData();
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to delete customer.');
        }
      },
    });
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
      <View style={styles.header}>
        <Searchbar
          placeholder="Search customer, code, or place"
          value={search}
          onChangeText={setSearch}
          placeholderTextColor={fieldlyColors.textSubtle}
          iconColor={fieldlyColors.textMuted}
          style={styles.searchbar}
          inputStyle={styles.searchInput}
          elevation={0}
        />
        <View style={styles.filterRow}>
          {(['all', 'active', 'inactive'] as StatusFilter[]).map((mode) => (
            <Chip
              key={mode}
              selected={filter === mode}
              showSelectedCheck={false}
              onPress={() => setFilter(mode)}
              style={[styles.chip, filter === mode && styles.chipSelected]}
              textStyle={filter === mode ? styles.chipTextSelected : styles.chipText}
            >
              {mode === 'all' ? 'All' : mode === 'active' ? 'Active' : 'Inactive'}
            </Chip>
          ))}
        </View>
      </View>

      <View style={styles.sheet}>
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
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(96, insets.bottom + 84) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={fieldlyColors.primary}
            />
          }
          renderItem={({ item }) => (
            <Surface style={styles.card} elevation={1}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleBlock}>
                  <Text variant="titleMedium" style={styles.name}>
                    {item.name}
                  </Text>
                  <Text variant="bodySmall" style={styles.subText}>
                    {item.code ? `#${item.code} • ` : ''}
                    {item.address?.trim() || 'No address description'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    item.is_active ? styles.activeBadge : styles.inactiveBadge,
                  ]}
                >
                  <Text
                    variant="labelSmall"
                    style={item.is_active ? styles.activeText : styles.inactiveText}
                  >
                    {item.is_active ? 'Active' : 'Inactive'}
                  </Text>
                </View>
              </View>

              <Text variant="bodySmall" style={styles.coords}>
                {item.latitude.toFixed(6)}, {item.longitude.toFixed(6)} • Range{' '}
                {formatMeters(item.geofence_radius_meters)}
              </Text>

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => openEdit(item)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    styles.editBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name="pencil-outline"
                    size={15}
                    color={fieldlyColors.charcoal}
                  />
                  <Text variant="labelMedium" style={styles.editBtnText}>
                    Edit
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => confirmToggleActive(item)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    item.is_active ? styles.deactivateBtn : styles.reactivateBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={item.is_active ? 'power' : 'restore'}
                    size={15}
                    color={item.is_active ? fieldlyColors.warning : fieldlyColors.success}
                  />
                  <Text
                    variant="labelMedium"
                    style={item.is_active ? styles.deactivateBtnText : styles.reactivateBtnText}
                  >
                    {item.is_active ? 'Deactivate' : 'Reactivate'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => confirmDelete(item)}
                  accessibilityLabel={`Delete ${item.name}`}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.btnPressed]}
                >
                  <MaterialCommunityIcons
                    name="trash-can-outline"
                    size={17}
                    color={fieldlyColors.error}
                  />
                </Pressable>
              </View>
            </Surface>
          )}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text variant="titleMedium" style={styles.emptyTitle}>
                No customers found
              </Text>
              <Text variant="bodySmall" style={styles.emptySubtitle}>
                Tap + to add a customer right from your current GPS position.
              </Text>
            </View>
          }
        />
      </View>

      <FAB
        icon="plus"
        color={fieldlyColors.primaryBright}
        style={[styles.fab, { bottom: Math.max(22, insets.bottom + 14) }]}
        onPress={openCreate}
      />

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text variant="titleLarge" style={styles.modalTitle}>
                {form.id ? 'Edit Customer' : 'Add Customer'}
              </Text>
              <IconButton icon="close" onPress={() => setModalVisible(false)} />
            </View>

            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <TextInput
                label="Customer Name *"
                mode="outlined"
                value={form.name}
                onChangeText={(v) => setForm((p) => ({ ...p, name: v }))}
                style={styles.input}
              />
              <TextInput
                label="Code (optional)"
                mode="outlined"
                value={form.code}
                onChangeText={(v) => setForm((p) => ({ ...p, code: v }))}
                style={styles.input}
              />
              <TextInput
                label="Address / Place"
                mode="outlined"
                value={form.address}
                onChangeText={(v) => setForm((p) => ({ ...p, address: v }))}
                style={styles.input}
              />

              <View style={styles.locationActionsRow}>
                <Pressable
                  disabled={locating}
                  onPress={handleUsePhoneGps}
                  style={({ pressed }) => [
                    styles.locActionBtn,
                    styles.gpsBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  {locating ? (
                    <ActivityIndicator size={15} color={fieldlyColors.primaryBright} />
                  ) : (
                    <MaterialCommunityIcons
                      name="crosshairs-gps"
                      size={16}
                      color={fieldlyColors.primaryBright}
                    />
                  )}
                  <Text variant="labelMedium" style={styles.gpsBtnText}>
                    Phone GPS
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleOpenGoogleMaps()}
                  style={({ pressed }) => [
                    styles.locActionBtn,
                    styles.mapsBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name="google-maps"
                    size={16}
                    color={fieldlyColors.primaryDark}
                  />
                  <Text variant="labelMedium" style={styles.mapsBtnText}>
                    Google Maps
                  </Text>
                </Pressable>
              </View>
              <Text variant="labelSmall" style={styles.mapsHint}>
                Tip: Long-press a place in Google Maps to copy its latitude &amp; longitude.
              </Text>

              <View style={styles.coordInputs}>
                <TextInput
                  label="Latitude *"
                  mode="outlined"
                  keyboardType="numeric"
                  value={form.latitude}
                  onChangeText={(v) => setForm((p) => ({ ...p, latitude: v }))}
                  style={styles.coordInput}
                />
                <TextInput
                  label="Longitude *"
                  mode="outlined"
                  keyboardType="numeric"
                  value={form.longitude}
                  onChangeText={(v) => setForm((p) => ({ ...p, longitude: v }))}
                  style={styles.coordInput}
                />
              </View>

              {form.id ? (
                <TextInput
                  label="Allowed Distance (meters) *"
                  mode="outlined"
                  keyboardType="numeric"
                  value={form.radius}
                  onChangeText={(v) => setForm((p) => ({ ...p, radius: v }))}
                  style={styles.input}
                />
              ) : null}

              {modalError ? (
                <View style={styles.errorBox}>
                  <MaterialCommunityIcons
                    name="alert-circle"
                    size={18}
                    color={fieldlyColors.error}
                  />
                  <Text variant="bodySmall" style={styles.errorText}>
                    {modalError}
                  </Text>
                </View>
              ) : null}

              <Button
                mode="contained"
                loading={saving}
                disabled={saving}
                onPress={handleSave}
                style={styles.saveButton}
                contentStyle={styles.saveContent}
              >
                {form.id ? 'Save Changes' : 'Add Customer'}
              </Button>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <FieldlyAlert
        visible={confirmState.visible}
        tone={confirmState.tone}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel="Cancel"
        onCancel={() => setConfirmState((prev) => ({ ...prev, visible: false, onConfirm: null }))}
        onClose={() => {
          const action = confirmState.onConfirm;
          setConfirmState((prev) => ({ ...prev, visible: false, onConfirm: null }));
          if (action) void action();
        }}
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
  },
  header: {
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
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  chip: {
    backgroundColor: fieldlyColors.charcoalElevated,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
  },
  chipSelected: {
    backgroundColor: fieldlyColors.primaryBright,
    borderColor: fieldlyColors.primaryBright,
  },
  chipText: {
    color: fieldlyColors.onCharcoalMuted,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: fieldlyColors.onPrimaryDark,
    fontWeight: '700',
  },
  sheet: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 16,
    marginBottom: 4,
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
    paddingBottom: 96,
    gap: 12,
    flexGrow: 1,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE9E6',
    gap: 6,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTitleBlock: {
    flex: 1,
  },
  name: {
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  subText: {
    color: fieldlyColors.textMuted,
    marginTop: 2,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activeBadge: {
    backgroundColor: fieldlyColors.successBg,
    borderWidth: 1,
    borderColor: fieldlyColors.successBorder,
  },
  inactiveBadge: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderWidth: 1,
    borderColor: fieldlyColors.borderStrong,
  },
  activeText: {
    color: fieldlyColors.success,
    fontWeight: '700',
  },
  inactiveText: {
    color: fieldlyColors.textMuted,
    fontWeight: '700',
  },
  coords: {
    color: fieldlyColors.textSubtle,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: fieldlyColors.surfaceVariant,
  },
  actionBtn: {
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  btnPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  editBtn: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
    borderColor: fieldlyColors.borderStrong,
  },
  editBtnText: {
    color: fieldlyColors.charcoal,
    fontWeight: '700',
  },
  deactivateBtn: {
    flex: 1.25,
    backgroundColor: fieldlyColors.warningBg,
    borderColor: fieldlyColors.warningBorder,
  },
  deactivateBtnText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '700',
  },
  reactivateBtn: {
    flex: 1.25,
    backgroundColor: fieldlyColors.successBg,
    borderColor: fieldlyColors.successBorder,
  },
  reactivateBtnText: {
    color: fieldlyColors.success,
    fontWeight: '700',
  },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: fieldlyColors.errorBg,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
    justifyContent: 'center',
    alignItems: 'center',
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
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 22,
    backgroundColor: fieldlyColors.charcoal,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: fieldlyColors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 8,
    paddingTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: fieldlyColors.surfaceVariant,
  },
  modalTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  modalBody: {
    padding: 18,
    gap: 10,
  },
  input: {
    backgroundColor: fieldlyColors.surface,
  },
  locationActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  locActionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
  },
  gpsBtn: {
    backgroundColor: fieldlyColors.charcoal,
    borderColor: fieldlyColors.charcoal,
  },
  gpsBtnText: {
    color: fieldlyColors.onCharcoal,
    fontWeight: '700',
  },
  mapsBtn: {
    backgroundColor: fieldlyColors.primaryContainer,
    borderColor: fieldlyColors.warningBorder,
  },
  mapsBtnText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '700',
  },
  mapsHint: {
    color: fieldlyColors.textSubtle,
    marginBottom: 2,
  },
  coordInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  coordInput: {
    flex: 1,
    backgroundColor: fieldlyColors.surface,
  },
  saveButton: {
    marginTop: 8,
    borderRadius: 12,
  },
  saveContent: {
    paddingVertical: 6,
  },
});
