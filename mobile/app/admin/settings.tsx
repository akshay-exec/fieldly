import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Surface, Switch, Text, TextInput } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { updateAppSettingsAsAdmin } from '@/services/admin';
import { fetchAppSettings } from '@/services/attendance';

export default function AdminSettingsScreen() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [defaultRadius, setDefaultRadius] = useState('20');
  const [maxAccuracy, setMaxAccuracy] = useState('20');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [punchOutRequired, setPunchOutRequired] = useState(false);
  const [showBlockedAttempts, setShowBlockedAttempts] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function init() {
      try {
        const s = await fetchAppSettings();
        if (active) {
          setDefaultRadius(String(s.default_geofence_radius_meters));
          setMaxAccuracy(String(s.max_gps_accuracy_meters));
          setTimezone(s.default_timezone);
          setPunchOutRequired(s.punch_out_required);
          setShowBlockedAttempts(s.show_blocked_attempts ?? true);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load settings.');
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

  async function handleSave() {
    setErrorMessage(null);
    setSavedMessage(null);

    const radius = Number(defaultRadius);
    const accuracy = Number(maxAccuracy);
    if (Number.isNaN(radius) || radius <= 0) {
      setErrorMessage('Default premises distance must be greater than 0 meters.');
      return;
    }
    if (Number.isNaN(accuracy) || accuracy <= 0) {
      setErrorMessage('Max GPS accuracy must be greater than 0 meters.');
      return;
    }

    setSaving(true);
    try {
      await updateAppSettingsAsAdmin({
        default_geofence_radius_meters: Math.round(radius),
        max_gps_accuracy_meters: accuracy,
        punch_out_required: punchOutRequired,
        show_blocked_attempts: showBlockedAttempts,
        default_timezone: timezone.trim() || 'Asia/Kolkata',
      });
      setSavedMessage('Settings saved. Changes apply immediately on the next Punch IN.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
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

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.topBand} />
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Surface style={styles.card} elevation={1}>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Global Attendance Rules
            </Text>
            <Text variant="bodySmall" style={styles.subtitle}>
              Changes apply immediately without rebuilding the mobile app.
            </Text>

            <TextInput
              label="Default Premises Distance (meters)"
              mode="outlined"
              keyboardType="numeric"
              value={defaultRadius}
              onChangeText={setDefaultRadius}
              outlineColor={fieldlyColors.borderStrong}
              activeOutlineColor={fieldlyColors.primary}
              style={styles.input}
            />

            <TextInput
              label="Max GPS Accuracy (meters)"
              mode="outlined"
              keyboardType="numeric"
              value={maxAccuracy}
              onChangeText={setMaxAccuracy}
              outlineColor={fieldlyColors.borderStrong}
              activeOutlineColor={fieldlyColors.primary}
              style={styles.input}
            />

            <TextInput
              label="Reporting Timezone"
              mode="outlined"
              value={timezone}
              onChangeText={setTimezone}
              outlineColor={fieldlyColors.borderStrong}
              activeOutlineColor={fieldlyColors.primary}
              style={styles.input}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text variant="bodyMedium" style={styles.switchTitle}>
                  Require Punch OUT
                </Text>
                <Text variant="bodySmall" style={styles.switchHint}>
                  Keep off for v1 (Punch IN completes each visit immediately).
                </Text>
              </View>
              <Switch
                value={punchOutRequired}
                onValueChange={setPunchOutRequired}
                color={fieldlyColors.primaryBright}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text variant="bodyMedium" style={styles.switchTitle}>
                  Show Blocked Attempts
                </Text>
                <Text variant="bodySmall" style={styles.switchHint}>
                  Display today&apos;s blocked Punch IN attempts in Admin console.
                </Text>
              </View>
              <Switch
                value={showBlockedAttempts}
                onValueChange={setShowBlockedAttempts}
                color={fieldlyColors.primaryBright}
              />
            </View>

            {errorMessage ? (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
                <Text variant="bodySmall" style={styles.errorText}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {savedMessage ? (
              <View style={styles.successBox}>
                <MaterialCommunityIcons
                  name="check-circle"
                  size={18}
                  color={fieldlyColors.success}
                />
                <Text variant="bodySmall" style={styles.successText}>
                  {savedMessage}
                </Text>
              </View>
            ) : null}

            <Button
              mode="contained"
              icon="content-save-outline"
              loading={saving}
              disabled={saving}
              buttonColor={fieldlyColors.charcoal}
              textColor={fieldlyColors.primaryBright}
              onPress={handleSave}
              style={styles.saveButton}
              contentStyle={styles.saveContent}
              labelStyle={styles.saveLabel}
            >
              Save Settings
            </Button>
          </Surface>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: fieldlyColors.charcoal,
  },
  topBand: {
    height: 12,
    backgroundColor: fieldlyColors.charcoal,
  },
  sheet: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  container: {
    padding: 16,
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
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#ECE9E6',
    gap: 10,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  sectionTitle: {
    fontWeight: '800',
    color: fieldlyColors.text,
  },
  subtitle: {
    color: fieldlyColors.textMuted,
    marginBottom: 4,
  },
  input: {
    backgroundColor: fieldlyColors.surface,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: fieldlyColors.background,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
    marginTop: 4,
  },
  switchText: {
    flex: 1,
  },
  switchTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  switchHint: {
    color: fieldlyColors.textMuted,
    marginTop: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: fieldlyColors.errorBg,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: fieldlyColors.successBg,
    borderWidth: 1,
    borderColor: fieldlyColors.successBorder,
  },
  successText: {
    flex: 1,
    color: fieldlyColors.success,
    fontWeight: '600',
  },
  saveButton: {
    marginTop: 6,
    borderRadius: 12,
  },
  saveContent: {
    paddingVertical: 7,
  },
  saveLabel: {
    fontWeight: '800',
  },
});
