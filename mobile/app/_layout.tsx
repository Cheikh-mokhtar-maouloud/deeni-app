import { useEffect, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { AppState, I18nManager } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/auth';
import { startAutoSync, flush } from '@/outbox';
import { AnimatedSplash } from '@/Splash';
import { C, Loading } from '@/ui';

// Keep the native splash until the animated one takes over.
void SplashScreen.preventAutoHideAsync();

// The whole app is right-to-left (Arabic).
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

function Gate() {
  const { ready, user, unlocked, setUnlocked } = useAuth();
  // Lock again when the phone leaves the app, so nobody else can see people's debts.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') setUnlocked(false);
    });
    return () => sub.remove();
  }, [setUnlocked]);
  useEffect(() => {
    if (!user) return;
    void flush();
    return startAutoSync();
  }, [user]);
  if (!ready) return <Loading />;

  return (
    <Stack screenOptions={{ headerTitleAlign: 'center', headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !unlocked}>
        <Stack.Screen name="lock" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && unlocked}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="record" options={{ title: 'التسجيل', presentation: 'fullScreenModal' }} />
        <Stack.Screen name="confirm" options={{ title: 'التأكيد' }} />
        <Stack.Screen name="manual" options={{ title: 'إدخال باليد' }} />
        <Stack.Screen name="price/[id]" options={{ title: 'بكم؟', presentation: 'modal' }} />
        <Stack.Screen name="customer/[id]" options={{ title: 'حساب الزبون' }} />
        <Stack.Screen name="customer/new" options={{ title: 'زبون جديد', presentation: 'modal' }} />
        <Stack.Screen name="statement/[id]" options={{ title: 'كشف الحساب' }} />
        <Stack.Screen name="dictionary" options={{ title: 'القاموس' }} />
        <Stack.Screen name="workers" options={{ title: 'العمال والصلاحيات' }} />
        <Stack.Screen name="audit" options={{ title: 'سجل التعديلات' }} />
        <Stack.Screen name="settings" options={{ title: 'الأمان والثقة' }} />
        <Stack.Screen name="notebook" options={{ title: 'نقل الدفتر القديم' }} />
        <Stack.Screen name="families" options={{ title: 'حساب العائلة' }} />
        <Stack.Screen name="bad-debts" options={{ title: 'الديون الميؤوس منها' }} />
        <Stack.Screen name="suppliers" options={{ title: 'دفتر المورّدين' }} />
        <Stack.Screen name="payments" options={{ title: 'الدفع من الهاتف' }} />
        <Stack.Screen name="consent" options={{ title: 'موافقة الزبائن' }} />
        <Stack.Screen name="disputes" options={{ title: 'بلاغات الزبائن' }} />
      </Stack.Protected>
    </Stack>
  );
}

function WithSplash() {
  const { ready } = useAuth();
  const [splash, setSplash] = useState(true);
  return (
    <>
      <StatusBar style={splash ? 'light' : 'dark'} />
      <Gate />
      {splash ? <AnimatedSplash ready={ready} onDone={() => setSplash(false)} /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <WithSplash />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
