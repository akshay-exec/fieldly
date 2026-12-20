import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  ActivityIndicator,
  Button,
  FAB,
  IconButton,
  SegmentedButtons,
  Surface,
  Text,
  TextInput,
} from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import {
  createEmployeeViaEdgeFunction,
  listProfilesForAdmin,
  updateProfileAccessAsAdmin,
} from '@/services/admin';
import type { ProfileRecord, UserRole } from '@/types';

export default function AdminEmployeesScreen() {
  const { session, profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const currentUserId = session?.user.id ?? null;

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
  const [role, setRole] = useState<UserRole>('employee');
  const [securePassword, setSecurePassword] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);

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
    setRole('employee');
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
        role,
      });
      setModalVisible(false);
      setNoticeMessage(`Created ${role} account for "${fullName.trim()}". They can sign in now.`);
      await loadProfiles();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setCreating(false);
    }
  }

  function confirmRoleSwitch(target: ProfileRecord) {
    const nextRole: UserRole = target.role === 'admin' ? 'employee' : 'admin';
    Alert.alert(
      `Change role to ${nextRole}?`,
      `"${target.full_name || 'User'}" will become ${nextRole}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await updateProfileAccessAsAdmin(target.id, { role: nextRole });
              await loadProfiles();
            } catch (err) {
              setErrorMessage(err instanceof Error ? err.message : 'Unable to change role.');
            }
          },
        },
      ],
    );
  }

  function confirmToggleActive(target: ProfileRecord) {
    Alert.alert(
      target.is_active ? 'Deactivate user?' : 'Reactivate user?',
      target.is_active
        ? `"${target.full_name || 'User'}" will no longer be able to access Fieldly.`
        : `"${target.full_name || 'User'}" will regain access to Fieldly.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: target.is_active ? 'Deactivate' : 'Reactivate',
          onPress: async () => {
            try {
              await updateProfileAccessAsAdmin(target.id, { is_active: !target.is_active });
              await loadProfiles();
            } catch (err) {
              setErrorMessage(err instanceof Error ? err.message : 'Unable to update status.');
            }
          },
        },
      ],
    );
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

  const employees = profiles.filter((p) => p.role === 'employee');
  const admins = profiles.filter((p) => p.role === 'admin');

  return (
    <View style={styles.flex}>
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
          title={`Employees (${employees.length})`}
          items={employees}
          emptyText="No employee accounts yet. Tap + to create one."
          currentUserId={currentUserId}
          onToggleRole={confirmRoleSwitch}
          onToggleActive={confirmToggleActive}
        />

        <RoleSection
          title={`Administrators (${admins.length})`}
          items={admins}
          emptyText="No administrator accounts found."
          currentUserId={currentUserId}
          onToggleRole={confirmRoleSwitch}
          onToggleActive={confirmToggleActive}
        />
      </ScrollView>

      <FAB
        icon="account-plus"
        label="Add User"
        color={fieldlyColors.onPrimary}
        style={styles.fab}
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
                Create User Account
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

              <Text variant="labelMedium" style={styles.roleLabel}>
                Role
              </Text>
              <SegmentedButtons
                value={role}
                onValueChange={(value) => setRole(value as UserRole)}
                buttons={[
                  { value: 'employee', label: 'Employee', icon: 'account-outline' },
                  { value: 'admin', label: 'Admin', icon: 'shield-account-outline' },
                ]}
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
                Create Account
              </Button>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function RoleSection({
  title,
  items,
  emptyText,
  currentUserId,
  onToggleRole,
  onToggleActive,
}: {
  title: string;
  items: ProfileRecord[];
  emptyText: string;
  currentUserId: string | null;
  onToggleRole: (p: ProfileRecord) => void;
  onToggleActive: (p: ProfileRecord) => void;
}) {
  return (
    <Surface style={styles.sectionCard} elevation={0}>
      <Text variant="titleMedium" style={styles.sectionTitle}>
        {title}
      </Text>
      {items.length === 0 ? (
        <Text variant="bodySmall" style={styles.emptyText}>
          {emptyText}
        </Text>
      ) : (
        <View style={styles.list}>
          {items.map((p) => {
            const isMe = p.id === currentUserId;
            return (
              <View key={p.id} style={styles.userCard}>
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
                    <Button mode="outlined" compact onPress={() => onToggleRole(p)}>
                      Make {p.role === 'admin' ? 'Employee' : 'Admin'}
                    </Button>
                    <Button
                      mode="outlined"
                      compact
                      textColor={p.is_active ? fieldlyColors.warning : fieldlyColors.success}
                      onPress={() => onToggleActive(p)}
                    >
                      {p.is_active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </Surface>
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
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  sectionCard: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  sectionTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
    marginBottom: 10,
  },
  emptyText: {
    color: fieldlyColors.textSubtle,
  },
  list: {
    gap: 10,
  },
  userCard: {
    backgroundColor: fieldlyColors.surfaceVariant,
    borderRadius: 12,
    padding: 12,
    gap: 8,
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
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  userPhone: {
    color: fieldlyColors.textMuted,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  activeBadge: {
    backgroundColor: fieldlyColors.successBg,
  },
  inactiveBadge: {
    backgroundColor: '#E2E8F0',
  },
  activeText: {
    color: fieldlyColors.success,
    fontWeight: '600',
  },
  inactiveText: {
    color: fieldlyColors.textMuted,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 22,
    backgroundColor: fieldlyColors.primary,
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
