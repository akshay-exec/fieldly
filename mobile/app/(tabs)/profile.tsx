import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Divider, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { fetchAppSettings } from '@/services/attendance';
import type { AppSettingsRecord } from '@/types';
import { formatMeters } from '@/utils/format';

export default function ProfileScreen() {
  const { session, profile, signOut } = useAuth();
  const [settings, setSettings] = useState<AppSettingsRecord | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await fetchAppSettings();
        if (active) setSettings(result);
      } catch {
        // Non-blocking on profile view
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Surface style={styles.card} elevation={0}>
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <MaterialCommunityIcons name="account" size={32} color={fieldlyColors.onPrimary} />
          </View>
          <View style={styles.identityBlock}>
            <Text variant="titleLarge" style={styles.name}>
              {profile?.full_name || 'Fieldly User'}
            </Text>
            <Text variant="bodySmall" style={styles.email}>
              {session?.user.email ?? '—'}
            </Text>
            <View style={styles.roleBadge}>
              <Text variant="labelSmall" style={styles.roleText}>
                {(profile?.role ?? 'employee').toUpperCase()}
              </Text>
            </View>
          </View>
        </View>
      </Surface>

      <Surface style={styles.card} elevation={0}>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          Attendance Rules
        </Text>

        <View style={styles.settingRow}>
          <Text variant="bodyMedium" style={styles.settingLabel}>
            Default Premises Distance
          </Text>
          <Text variant="bodyMedium" style={styles.settingValue}>
            {formatMeters(settings?.default_geofence_radius_meters ?? 20)}
          </Text>
        </View>
        <Divider style={styles.divider} />

        <View style={styles.settingRow}>
          <Text variant="bodyMedium" style={styles.settingLabel}>
            Max GPS Accuracy
          </Text>
          <Text variant="bodyMedium" style={styles.settingValue}>
            ≤ {formatMeters(settings?.max_gps_accuracy_meters ?? 20)}
          </Text>
        </View>
        <Divider style={styles.divider} />

        <View style={styles.settingRow}>
          <Text variant="bodyMedium" style={styles.settingLabel}>
            Punch OUT Required
          </Text>
          <Text variant="bodyMedium" style={styles.settingValue}>
            {settings?.punch_out_required ? 'Yes' : 'No'}
          </Text>
        </View>
        <Divider style={styles.divider} />

        <View style={styles.settingRow}>
          <Text variant="bodyMedium" style={styles.settingLabel}>
            Timezone
          </Text>
          <Text variant="bodyMedium" style={styles.settingValue}>
            {profile?.timezone ?? settings?.default_timezone ?? 'Asia/Kolkata'}
          </Text>
        </View>
      </Surface>

      <Button
        mode="outlined"
        icon="logout"
        textColor={fieldlyColors.error}
        onPress={handleSignOut}
        loading={signingOut}
        disabled={signingOut}
        style={styles.signOutButton}
        contentStyle={styles.signOutContent}
      >
        Sign Out
      </Button>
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
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: fieldlyColors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  identityBlock: {
    flex: 1,
  },
  name: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  email: {
    color: fieldlyColors.textMuted,
    marginTop: 2,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: fieldlyColors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    marginTop: 6,
  },
  roleText: {
    color: fieldlyColors.onPrimaryContainer,
    fontWeight: '700',
  },
  sectionTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  settingLabel: {
    color: fieldlyColors.textMuted,
  },
  settingValue: {
    color: fieldlyColors.text,
    fontWeight: '600',
  },
  divider: {
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  signOutButton: {
    borderColor: '#FECACA',
    backgroundColor: fieldlyColors.surface,
    borderRadius: 12,
    marginTop: 6,
  },
  signOutContent: {
    paddingVertical: 6,
  },
});
