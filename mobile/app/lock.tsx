// Screen 11: the app opens with the face (or fingerprint), the PIN is the backup. Each seller has his own PIN.
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import type { User } from '@/types';
import { AnimatedLogo } from '@/Logo';
import { Btn, C, ErrorText, NumPad, T } from '@/ui';

const pinKey = (userId: string) => `pin_${userId}`;
const hashPin = (userId: string, pin: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, `${userId}:${pin}`);

export default function Lock() {
  const { user, setUnlocked, switchUser, signOut } = useAuth();
  const [pin, setPin] = useState('');
  const [mode, setMode] = useState<'unlock' | 'create' | 'switch'>('unlock');
  const [target, setTarget] = useState<User | null>(null);
  const [sellers, setSellers] = useState<User[]>([]);
  const [hasFace, setHasFace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tryBiometric = useCallback(async () => {
    const enrolled = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    if (!enrolled) return;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'افتح ديني', cancelLabel: 'استعمل الرمز', disableDeviceFallback: true });
    if (r.success) setUnlocked(true);
  }, [setUnlocked]);

  useEffect(() => {
    (async () => {
      if (!user) return;
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      setHasFace(types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION));
      const stored = await SecureStore.getItemAsync(pinKey(user._id));
      if (!stored) setMode('create');
      else void tryBiometric();
      getCached<User[]>('/api/account/users').then((r) => setSellers(r.data.filter((u) => u.active !== false))).catch(() => {});
    })();
  }, [user, tryBiometric]);

  async function onComplete(value: string) {
    setError(null);
    if (!user) return;
    try {
      if (mode === 'create') {
        await api.post('/api/auth/pin', { pin: value, faceEnabled: true });
        await SecureStore.setItemAsync(pinKey(user._id), await hashPin(user._id, value));
        setUnlocked(true);
      } else if (mode === 'unlock') {
        const stored = await SecureStore.getItemAsync(pinKey(user._id));
        if (stored === (await hashPin(user._id, value))) setUnlocked(true);
        else setError('الرمز غير صحيح');
      } else if (mode === 'switch' && target) {
        const r = await api.post<{ token: string; user: User }>('/api/auth/switch-user', { userId: target._id, pin: value });
        await switchUser(r.token, r.user);
        await SecureStore.setItemAsync(pinKey(r.user._id), await hashPin(r.user._id, value));
        setUnlocked(true);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setPin('');
  }

  function onKey(k: string) {
    if (k === '⌫') return setPin((p) => p.slice(0, -1));
    if (k === '00') return;
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) void onComplete(next);
  }

  const title = mode === 'create' ? 'اختر رمزاً من 4 أرقام' : mode === 'switch' ? `رمز ${target?.name}` : `مرحباً ${user?.name ?? ''}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', marginBottom: 8 }}><AnimatedLogo size={110} loop /></View>
      <T size={30} bold center color={C.green}>ديني</T>
      <T size={18} center style={{ marginTop: 12 }}>{title}</T>
      {mode === 'unlock' ? <T muted center size={13}>انظر إلى الشاشة، أو أدخل الرمز</T> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14, marginVertical: 20 }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: i < pin.length ? C.green : C.border }} />
        ))}
      </View>
      <ErrorText error={error} />
      <NumPad onKey={onKey} />
      {mode === 'unlock' ? <Btn title={hasFace ? 'افتح ببصمة الوجه' : 'افتح بالبصمة'} kind="secondary" onPress={tryBiometric} /> : null}

      {sellers.length > 1 ? (
        <View style={{ marginTop: 16 }}>
          <T muted center size={13}>بائع آخر؟</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 }}>
            {sellers.filter((s) => s._id !== user?._id).map((s) => (
              <Pressable key={s._id} onPress={() => { setTarget(s); setMode('switch'); setPin(''); }} style={{ padding: 10, borderRadius: 10, backgroundColor: C.greenSoft }}>
                <T color={C.green}>{s.name}</T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <Btn title="خروج" kind="ghost" onPress={signOut} />
    </SafeAreaView>
  );
}
