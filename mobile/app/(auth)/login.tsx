import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Banner, Button, Surface, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { APP_NAME, APP_TAGLINE } from '../../../packages/shared/src/constants';

export default function LoginScreen() {
  const { signIn, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [secureText, setSecureText] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSignIn() {
    setErrorMessage(null);

    if (!isConfigured) {
      setErrorMessage(
        'Supabase is not configured yet. Create mobile/.env with your Project URL and public anon key, then restart Expo.',
      );
      return;
    }

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandHeader}>
            <View style={styles.logoBadge}>
              <MaterialCommunityIcons
                name="map-marker-check"
                size={36}
                color={fieldlyColors.onPrimary}
              />
            </View>
            <Text variant="headlineMedium" style={styles.brandTitle}>
              {APP_NAME}
            </Text>
            <Text variant="bodyMedium" style={styles.brandTagline}>
              {APP_TAGLINE}
            </Text>
          </View>

          {!isConfigured ? (
            <Banner visible icon="alert-circle-outline" style={styles.configBanner}>
              Add your Supabase Project URL and public key in mobile/.env and restart Expo to enable
              sign-in.
            </Banner>
          ) : null}

          <Surface style={styles.card} elevation={1}>
            <Text variant="titleLarge" style={styles.cardTitle}>
              Employee Sign In
            </Text>
            <Text variant="bodySmall" style={styles.cardSubtitle}>
              Use the account created by your administrator.
            </Text>

            <TextInput
              label="Email"
              value={email}
              onChangeText={setEmail}
              mode="outlined"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              left={<TextInput.Icon icon="email-outline" />}
              style={styles.input}
            />

            <TextInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              mode="outlined"
              secureTextEntry={secureText}
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              left={<TextInput.Icon icon="lock-outline" />}
              right={
                <TextInput.Icon
                  icon={secureText ? 'eye-outline' : 'eye-off-outline'}
                  onPress={() => setSecureText((prev) => !prev)}
                />
              }
              style={styles.input}
            />

            {errorMessage ? (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle" size={18} color={fieldlyColors.error} />
                <Text variant="bodySmall" style={styles.errorText}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            <Button
              mode="contained"
              onPress={handleSignIn}
              loading={submitting}
              disabled={submitting}
              contentStyle={styles.buttonContent}
              style={styles.signInButton}
            >
              Sign In
            </Button>
          </Surface>

          <Text variant="bodySmall" style={styles.footerNote}>
            Location is captured only when you Punch IN at a customer premises.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: fieldlyColors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: fieldlyColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  brandTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  brandTagline: {
    color: fieldlyColors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  configBanner: {
    marginBottom: 16,
    borderRadius: 12,
    backgroundColor: fieldlyColors.warningBg,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: fieldlyColors.border,
  },
  cardTitle: {
    fontWeight: '700',
    color: fieldlyColors.text,
  },
  cardSubtitle: {
    color: fieldlyColors.textMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  input: {
    marginBottom: 12,
    backgroundColor: fieldlyColors.surface,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: fieldlyColors.errorBg,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  signInButton: {
    marginTop: 4,
    borderRadius: 12,
  },
  buttonContent: {
    paddingVertical: 6,
  },
  footerNote: {
    marginTop: 20,
    textAlign: 'center',
    color: fieldlyColors.textSubtle,
  },
});
