import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Banner, Button, Surface, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { StatusBar } from 'expo-status-bar';
import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { APP_NAME } from '../../../packages/shared/src/constants';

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
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandHeader}>
            <View style={styles.logoBadge}>
              <MaterialCommunityIcons
                name="map-marker-check"
                size={38}
                color={fieldlyColors.primaryBright}
              />
            </View>
            <Text variant="headlineMedium" style={styles.brandTitle}>
              {APP_NAME}
            </Text>
          </View>

          {!isConfigured ? (
            <Banner visible icon="alert-circle-outline" style={styles.configBanner}>
              Add your Supabase Project URL and public key in mobile/.env and restart Expo to enable
              sign-in.
            </Banner>
          ) : null}

          <Surface style={styles.card} elevation={2}>
            <View style={styles.cardHeader}>
              <Text variant="titleLarge" style={styles.cardTitle}>
                Sign In
              </Text>
              <Text variant="bodySmall" style={styles.cardSubtitle}>
                Use the account created by your administrator.
              </Text>
            </View>

            <TextInput
              label="Email"
              value={email}
              onChangeText={setEmail}
              mode="outlined"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              outlineColor={fieldlyColors.borderStrong}
              activeOutlineColor={fieldlyColors.charcoal}
              outlineStyle={styles.inputOutline}
              left={<TextInput.Icon icon="email-outline" color={fieldlyColors.textSubtle} />}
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
              outlineColor={fieldlyColors.borderStrong}
              activeOutlineColor={fieldlyColors.charcoal}
              outlineStyle={styles.inputOutline}
              left={<TextInput.Icon icon="lock-outline" color={fieldlyColors.textSubtle} />}
              right={
                <TextInput.Icon
                  icon={secureText ? 'eye-outline' : 'eye-off-outline'}
                  color={fieldlyColors.textSubtle}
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
              buttonColor={fieldlyColors.charcoal}
              textColor={fieldlyColors.primaryBright}
              onPress={handleSignIn}
              loading={submitting}
              disabled={submitting}
              contentStyle={styles.buttonContent}
              labelStyle={styles.signInLabel}
              style={styles.signInButton}
            >
              Sign In
            </Button>
          </Surface>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 96,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: fieldlyColors.charcoalElevated,
    borderWidth: 2,
    borderColor: fieldlyColors.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: fieldlyColors.charcoal,
    letterSpacing: 0.2,
  },
  configBanner: {
    marginBottom: 16,
    borderRadius: 12,
    backgroundColor: fieldlyColors.warningBg,
  },
  card: {
    backgroundColor: fieldlyColors.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E7E5E4',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  },
  cardHeader: {
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: fieldlyColors.charcoal,
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    color: fieldlyColors.textMuted,
    marginTop: 5,
    lineHeight: 19,
  },
  input: {
    marginBottom: 14,
    backgroundColor: '#FAFAF9',
  },
  inputOutline: {
    borderRadius: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: fieldlyColors.errorBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: fieldlyColors.errorBorder,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    color: fieldlyColors.error,
  },
  signInButton: {
    marginTop: 8,
    borderRadius: 14,
  },
  signInLabel: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  buttonContent: {
    paddingVertical: 8,
  },
});
