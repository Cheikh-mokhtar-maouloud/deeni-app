import { Tabs } from 'expo-router';
import { ColorValue, Text } from 'react-native';
import { C } from '@/ui';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ fontSize: 20, color }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: C.green, headerTitleAlign: 'center', headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, sceneStyle: { backgroundColor: C.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'الرئيسية', tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="customers" options={{ title: 'الزبائن', tabBarIcon: icon('☰') }} />
      <Tabs.Screen name="pending" options={{ title: 'بلا سعر', tabBarIcon: icon('?') }} />
      <Tabs.Screen name="more" options={{ title: 'المزيد', tabBarIcon: icon('⋯') }} />
    </Tabs>
  );
}
