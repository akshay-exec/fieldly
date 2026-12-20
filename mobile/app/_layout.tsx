import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { fieldlyColors, fieldlyPaperTheme } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/hooks/useAuth';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      void SplashScreen.hideAsync();
    }
  }, [isLoading]);

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [session, isLoading, segments, router]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={fieldlyColors.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: fieldlyColors.surface },
        headerTintColor: fieldlyColors.text,
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="customers/[id]"
        options={{
          title: 'Customer Visit',
          headerBackTitle: 'Customers',
        }}
      />
      <Stack.Screen
        name="admin/customers"
        options={{
          title: 'Manage Customers',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen
        name="admin/routes"
        options={{
          title: 'Daily Planned Routes',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen
        name="admin/employees"
        options={{
          title: 'Employees & Admins',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen
        name="admin/visits"
        options={{
          title: 'All Visits',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen
        name="admin/reports"
        options={{
          title: 'Daily Reports',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen
        name="admin/settings"
        options={{
          title: 'Attendance Rules',
          headerBackTitle: 'Admin',
        }}
      />
      <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PaperProvider theme={fieldlyPaperTheme}>
        <AuthProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AuthProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: fieldlyColors.background,
  },
});
