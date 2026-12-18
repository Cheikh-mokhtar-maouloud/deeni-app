// Login with a code sent to the phone. Also how the merchant gets his whole notebook back on a new phone.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/api';
import { useAuth } from '@/auth';
import type { Merchant, User } from '@/types';
import { AnimatedLogo } from '@/Logo';
import { Btn, C, ErrorText, Input, T } from '@/ui';

export default function Login() {
  const { signIn } = useAuth();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [shopName, setShopName] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  async function requestCode() {
    setError(null);
    setLoading(true);
    try {
      const r = await api.post<{ devCode?: string }>('/api/auth/request-code', { phone });
      setDevCode(r.devCode ?? null);
      setStep('code');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function verify() {
    setError(null);
    setLoading(true);
    try {
      const r = await api.post<{ token: string; user: User; merchant: Merchant }>('/api/auth/verify', { phone, code, shopName, name });
      await signIn(r.token, r.user, r.merchant);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <View style={{ alignItems: 'center', marginBottom: 8 }}><AnimatedLogo size={110} loop /></View>
        <T size={34} bold center color={C.green}>ديني</T>
        <T muted center style={{ marginBottom: 28 }}>دفتر الديون بصوتك</T>
        <ErrorText error={error} />
        {step === 'phone' ? (
          <View>
            <Input label="رقم هاتفك" keyboardType="phone-pad" value={phone} onChangeText={setPhone} placeholder="مثال: 22334455" maxLength={12} />
            <Btn title="أرسل الرمز" onPress={requestCode} loading={loading} disabled={phone.replace(/\D/g, '').length < 8} />
            <T muted size={13} center style={{ marginTop: 16 }}>
              غيّرت هاتفك؟ أدخل نفس الرقم، وسيرجع دفترك كاملاً.
            </T>
          </View>
        ) : (
          <View>
            <Input label="الرمز الذي وصلك" keyboardType="number-pad" value={code} onChangeText={setCode} maxLength={6} />
            {devCode ? <T muted size={12} center>رمز التجربة: {devCode}</T> : null}
            <Input label="اسم الدكان (أول مرة فقط)" value={shopName} onChangeText={setShopName} />
            <Input label="اسمك (أول مرة فقط)" value={name} onChangeText={setName} />
            <Btn title="دخول" onPress={verify} loading={loading} disabled={code.length !== 6} />
            <Btn title="تغيير الرقم" kind="ghost" onPress={() => setStep('phone')} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
