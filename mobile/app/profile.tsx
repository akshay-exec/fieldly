import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Button, Divider, Surface, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { FadeSlideIn, StatusPill } from '@/components/ui';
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

  const isAdmin = profile?.role === 'admin';
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideIn>
        <View style={styles.heroCard}>
          <View style={styles.avatarRow}>
            <View style={styles.avatar}>
              <MaterialCommunityIcons
                name={isAdmin ? 'shield-account' : 'account-hard-hat'}
                size={32}
                color={fieldlyColors.primaryBright}
              />
            </View>
            <View style={styles.identityBlock}>
              <Text variant="headlineSmall" style={styles.name}>
                {profile?.full_name || 'Fieldly User'}
              </Text>
              <Text variant="bodySmall" style={styles.email}>
                {session?.user.email ?? '—'}
              </Text>
              <View style={styles.roleWrap}>
                <StatusPill
                  label={(profile?.role ?? 'employee').toUpperCase()}
                  tone={isAdmin ? 'amber' : 'charcoal'}
                  icon={isAdmin ? 'shield-check' : 'badge-account-outline'}
                />
              </View>
            </View>
          </View>
        </View>
      </FadeSlideIn>

      {isAdmin ? (
        <FadeSlideIn delay={60}>
          <Surface style={styles.card} elevation={0}>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Account Details
            </Text>

            <InfoRow
              icon="radar"
              label="Default Premises Distance"
              value={formatMeters(settings?.default_geofence_radius_meters ?? 20)}
            />
            <Divider style={styles.divider} />
            <InfoRow
              icon="crosshairs-gps"
              label="Max GPS Accuracy"
              value={`≤ ${formatMeters(settings?.max_gps_accuracy_meters ?? 20)}`}
            />
          </Surface>
        </FadeSlideIn>
      ) : null}

      <FadeSlideIn delay={110}>
        <Button
          mode="outlined"
          icon="logout"
          textColor={fieldlyColors.error}
          onPress={handleSignOut}
          loading={signingOut}
          disabled={signingOut}
          style={styles.signOutButton}
          contentStyle={styles.signOutContent}
          labelStyle={styles.signOutLabel}
        >
          Sign Out
        </Button>
      </FadeSlideIn>

      <Text variant="labelSmall" style={styles.versionText}>
        Fieldly v{appVersion}
      </Text>
    </ScrollView>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingLeft}>
        <MaterialCommunityIcons name={icon} size={18} color={fieldlyColors.primary} />
        <Text variant="bodyMedium" style={styles.settingLabel}>
          {label}
        </Text>
      </View>
      <Text variant="bodyMedium" style={styles.settingValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
    backgroundColor: fieldlyColors.background,
    flexGrow: 1,
  },
  heroCard: {
    backgroundColor: fieldlyColors.charcoal,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: fieldlyColors.charcoalBorder,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderWidth: 2,
    borderColor: fieldlyColors.primaryBright,
    justifyContent: 'center',
    alignItems: 'center',
  },
  identityBlock: {
    flex: 1,
  },
  name: {
    fontWeight: '800',
    color: fieldlyColors.onCharcoal,
  },
  email: {
    color: fieldlyColors.onCharcoalMuted,
    marginTop: 2,
  },
  roleWrap: {
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  sectionTitle: {
    fontWeight: '800',
    color: fieldlyColors.text,
    marginBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  settingLabel: {
    color: fieldlyColors.textMuted,
  },
  settingValue: {
    color: fieldlyColors.text,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  divider: {
    backgroundColor: fieldlyColors.surfaceVariant,
  },
  signOutButton: {
    borderColor: fieldlyColors.errorBorder,
    backgroundColor: fieldlyColors.surface,
    borderRadius: 14,
  },
  signOutContent: {
    paddingVertical: 7,
  },
  signOutLabel: {
    fontWeight: '700',
  },
  versionText: {
    textAlign: 'center',
    color: fieldlyColors.textSubtle,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
});
