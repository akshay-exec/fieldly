import { Tabs } from 'expo-router';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { fieldlyColors } from '@/constants/theme';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: fieldlyColors.primary,
        tabBarInactiveTintColor: fieldlyColors.textSubtle,
        tabBarStyle: {
          backgroundColor: fieldlyColors.surface,
          borderTopColor: fieldlyColors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        headerStyle: {
          backgroundColor: fieldlyColors.surface,
        },
        headerTintColor: fieldlyColors.text,
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Customers',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="store-marker-outline"
              color={typeof color === 'string' ? color : fieldlyColors.textSubtle}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Today',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="clipboard-check-outline"
              color={typeof color === 'string' ? color : fieldlyColors.textSubtle}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="account-circle-outline"
              color={typeof color === 'string' ? color : fieldlyColors.textSubtle}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
