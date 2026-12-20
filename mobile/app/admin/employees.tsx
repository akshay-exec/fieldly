import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import {
  ActivityIndicator,
  Button,
  FAB,
  IconButton,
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
  createEmployeeViaEdgeFunction,
  deleteUserAsAdmin,
  listProfilesForAdmin,
  updateProfileAccessAsAdmin,
} from '@/services/admin';
import type { ProfileRecord, UserRole } from '@/types';

export default function AdminEmployeesScreen() {
  const insets = useSafeAreaInsets();
  const { role: roleParam } = useLocalSearchParams<{ role?: string }>();
  const navigation = useNavigation();
  const targetRole: UserRole = roleParam === 'admin' ? 'admin' : 'employee';
  const isAdminMode = targetRole === 'admin';

  const { session, profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const currentUserId = session?.user.id ?? null;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isAdminMode ? 'Admins' : 'Employees',
    });
  }, [navigation, isAdminMode]);

  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [securePassword, setSecurePassword] = useState(true);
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

  const loadProfiles = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await listProfilesForAdmin();
      setProfiles(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load users.');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      await loadProfiles();
      if (active) setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, loadProfiles]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadProfiles();
    setRefreshing(false);
  }, [loadProfiles]);

  function openCreateModal() {
    setModalError(null);
    setNoticeMessage(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setSecurePassword(true);
    setModalVisible(true);
  }

  async function handleCreate() {
    setModalError(null);
    if (!fullName.trim()) {
      setModalError('Full name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setModalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setModalError('Password must be at least 8 characters.');
      return;
    }

    setCreating(true);
    try {
      await createEmployeeViaEdgeFunction({
        fullName,
        email,
        password,
        phone,
        role: targetRole,
      });
      setModalVisible(false);
      setNoticeMessage(
        `Created ${targetRole} account for "${fullName.trim()}". They can sign in now.`,
      );
      await loadProfiles();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setCreating(false);
    }
  }

  function confirmRoleSwitch(target: ProfileRecord) {
    const nextRole: UserRole = target.role === 'admin' ? 'employee' : 'admin';
    setConfirmState({
      visible: true,
      tone: 'amber',
      title: `Change role to ${nextRole}?`,
      message: `"${target.full_name || 'User'}" will become ${nextRole}.`,
      confirmLabel: 'Confirm',
      onConfirm: async () => {
        try {
          await updateProfileAccessAsAdmin(target.id, { role: nextRole });
          await loadProfiles();
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to change role.');
        }
      },
    });
  }

  function confirmToggleActive(target: ProfileRecord) {
    setConfirmState({
      visible: true,
      tone: target.is_active ? 'danger' : 'success',
      title: target.is_active ? 'Deactivate user?' : 'Reactivate user?',
      message: target.is_active
        ? `"${target.full_name || 'User'}" will no longer be able to access Fieldly.`
        : `"${target.full_name || 'User'}" will regain access to Fieldly.`,
      confirmLabel: target.is_active ? 'Deactivate' : 'Reactivate',
      onConfirm: async () => {
        try {
          await updateProfileAccessAsAdmin(target.id, { is_active: !target.is_active });
          await loadProfiles();
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to update status.');
        }
      },
    });
  }

  function confirmDeleteUser(target: ProfileRecord) {
    setConfirmState({
      visible: true,
      tone: 'danger',
      title: `Delete ${target.role}?`,
      message: `Permanently delete "${target.full_name || 'User'}" and all of their visit logs from the database? This cannot be undone.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        try {
          await deleteUserAsAdmin(target.id);
          setNoticeMessage(`Deleted "${target.full_name || 'User'}" from the database.`);
          await loadProfiles();
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to delete user.');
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

  const filteredProfiles = profiles.filter((p) => p.role === targetRole);

  return (
    <View style={styles.flex}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: Math.max(96, insets.bottom + 84) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={fieldlyColors.primary}
          />
        }
      >
        {noticeMessage ? (
          <View style={styles.successBox}>
            <MaterialCommunityIcons name="check-circle" size={18} color={fieldlyColors.success} />
            <Text variant="bodySmall" style={styles.successText}>
              {noticeMessage}
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
            <Text variant="bodySmall" style={styles.errorText}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <RoleSection
          items={filteredProfiles}
          emptyText={
            isAdminMode
              ? 'No administrator accounts found.'
              : 'No employee accounts yet. Tap + to create one.'
          }
          currentUserId={currentUserId}
          onToggleRole={confirmRoleSwitch}
          onToggleActive={confirmToggleActive}
          onDeleteUser={confirmDeleteUser}
        />
      </ScrollView>

      <FAB
        icon={isAdminMode ? 'shield-plus-outline' : 'account-plus'}
        label={isAdminMode ? 'Add Admin' : 'Add Employee'}
        color={fieldlyColors.primaryBright}
        style={[styles.fab, { bottom: Math.max(22, insets.bottom + 14) }]}
        onPress={openCreateModal}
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
                {isAdminMode ? 'Add Admin' : 'Add Employee'}
              </Text>
              <IconButton icon="close" onPress={() => setModalVisible(false)} />
            </View>

            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <TextInput
                label="Full Name *"
                mode="outlined"
                value={fullName}
                onChangeText={setFullName}
                style={styles.input}
              />

              <TextInput
                label="Email *"
                mode="outlined"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                style={styles.input}
              />

              <TextInput
                label="Temporary Password * (min 8 chars)"
                mode="outlined"
                autoCapitalize="none"
                secureTextEntry={securePassword}
                value={password}
                onChangeText={setPassword}
                right={
                  <TextInput.Icon
                    icon={securePassword ? 'eye-outline' : 'eye-off-outline'}
                    onPress={() => setSecurePassword((prev) => !prev)}
                  />
                }
                style={styles.input}
              />

              <TextInput
                label="Phone (optional)"
                mode="outlined"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                style={styles.input}
              />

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
                loading={creating}
                disabled={creating}
                onPress={handleCreate}
                style={styles.saveButton}
                contentStyle={styles.saveContent}
              >
                {isAdminMode ? 'Create Admin' : 'Create Employee'}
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

function RoleSection({
  items,
  emptyText,
  currentUserId,
  onToggleRole,
  onToggleActive,
  onDeleteUser,
}: {
  items: ProfileRecord[];
  emptyText: string;
  currentUserId: string | null;
  onToggleRole: (p: ProfileRecord) => void;
  onToggleActive: (p: ProfileRecord) => void;
  onDeleteUser: (p: ProfileRecord) => void;
}) {
  if (items.length === 0) {
    return (
      <View style={styles.emptyState}>
        <Text variant="bodyMedium" style={styles.emptyText}>
          {emptyText}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((p) => {
        const isMe = p.id === currentUserId;
        return (
          <Surface key={p.id} style={styles.userCard} elevation={1}>
            <View style={styles.userHeader}>
              <View style={styles.userInfo}>
                <Text variant="titleSmall" style={styles.userName}>
                  {p.full_name || 'Unnamed User'} {isMe ? '(You)' : ''}
                </Text>
                {p.phone ? (
                  <Text variant="bodySmall" style={styles.userPhone}>
                    {p.phone}
                  </Text>
                ) : null}
              </View>
              <View
                style={[
                  styles.statusBadge,
                  p.is_active ? styles.activeBadge : styles.inactiveBadge,
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={p.is_active ? styles.activeText : styles.inactiveText}
                >
                  {p.is_active ? 'Active' : 'Inactive'}
                </Text>
              </View>
            </View>

            {!isMe ? (
              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => onToggleRole(p)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    styles.roleSwitchBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={p.role === 'admin' ? 'account-outline' : 'shield-account-outline'}
                    size={15}
                    color={fieldlyColors.charcoal}
                  />
                  <Text variant="labelMedium" style={styles.roleSwitchText}>
                    Make {p.role === 'admin' ? 'Employee' : 'Admin'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onToggleActive(p)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    p.is_active ? styles.deactivateBtn : styles.reactivateBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={p.is_active ? 'power' : 'restore'}
                    size={15}
                    color={p.is_active ? fieldlyColors.warning : fieldlyColors.success}
                  />
                  <Text
                    variant="labelMedium"
                    style={p.is_active ? styles.deactivateBtnText : styles.reactivateBtnText}
                  >
                    {p.is_active ? 'Deactivate' : 'Reactivate'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onDeleteUser(p)}
                  accessibilityLabel={`Delete ${p.full_name || 'user'}`}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.btnPressed]}
                >
                  <MaterialCommunityIcons
                    name="trash-can-outline"
                    size={17}
                    color={fieldlyColors.error}
                  />
                </Pressable>
              </View>
            ) : null}
          </Surface>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
  },
  container: {
    padding: 16,
    paddingBottom: 96,
    gap: 14,
    flexGrow: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: fieldlyColors.background,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: fieldlyColors.successBg,
    borderWidth: 1,
    borderColor: fieldlyColors.successBorder,
  },
  successText: {
    flex: 1,
    color: fieldlyColors.success,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 64,
  },
  emptyText: {
    color: fieldlyColors.textSubtle,
    textAlign: 'center',
  },
  list: {
    gap: 12,
  },
  userCard: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE9E6',
    gap: 10,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  userHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  userPhone: {
    color: fieldlyColors.textMuted,
    marginTop: 2,
  },
  statusBadge: {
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
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: fieldlyColors.border,
  },
  actionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  btnPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  roleSwitchBtn: {
    backgroundColor: fieldlyColors.surface,
    borderColor: fieldlyColors.borderStrong,
  },
  roleSwitchText: {
    color: fieldlyColors.charcoal,
    fontWeight: '700',
  },
  deactivateBtn: {
    backgroundColor: fieldlyColors.warningBg,
    borderColor: fieldlyColors.warningBorder,
  },
  deactivateBtnText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '700',
  },
  reactivateBtn: {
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
  roleLabel: {
    color: fieldlyColors.textMuted,
    marginTop: 4,
  },
  saveButton: {
    marginTop: 8,
    borderRadius: 12,
  },
  saveContent: {
    paddingVertical: 6,
  },
});
