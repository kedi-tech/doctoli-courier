import { Tabs } from 'expo-router';

import { ShiftNav } from '@/components/shift-nav';

export default function ShiftLayout() {
  return (
    <Tabs
      tabBar={(props) => <ShiftNav {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: 'transparent' } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="wallet" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
