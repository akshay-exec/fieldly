import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';

export default function TabLayout() {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');
  const bottomInset = Math.max(8, insets.bottom);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: fieldlyColors.primaryBright,
        tabBarInactiveTintColor: fieldlyColors.onCharcoalMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.2,
        },
        // Employees only need the single Today dashboard (access search & profile from top bar).
        // Admins get the Today / Admin switcher at the bottom.
        tabBarStyle: isAdmin
          ? {
              backgroundColor: fieldlyColors.charcoal,
              borderTopWidth: 0,
              height: 54 + bottomInset,
              paddingBottom: bottomInset,
              paddingTop: 6,
              elevation: 0,
              shadowOpacity: 0,
            }
          : { display: 'none' },
        headerStyle: {
          backgroundColor: fieldlyColors.charcoal,
        },
        headerTintColor: fieldlyColors.onCharcoal,
        headerTitleStyle: {
          fontWeight: '800',
          letterSpacing: 0.3,
        },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Fieldly',
          headerTitleStyle: {
            fontSize: 24,
            fontWeight: '800',
            letterSpacing: 0.2,
          },
          tabBarLabel: 'Today',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="clipboard-check-outline"
              color={typeof color === 'string' ? color : fieldlyColors.onCharcoalMuted}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: 'Admin Console',
          tabBarLabel: 'Admin',
          href: isAdmin ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="shield-account-outline"
              color={typeof color === 'string' ? color : fieldlyColors.onCharcoalMuted}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
