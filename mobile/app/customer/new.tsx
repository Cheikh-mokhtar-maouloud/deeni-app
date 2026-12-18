import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { toMro } from '@/format';
import { Btn, Card, ErrorText, Input, Screen, T } from '@/ui';

export default function NewCustomer() {
  const params = useLocalSearchParams<{ name?: string }>();
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [name, setName] = useState(params.name ?? '');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const r = await api.post<{ sameNameCount: number }>('/api/customers', {
        name, nicknames: nickname ? [nickname] : [], phone: phone || undefined,
        creditLimit: toMro(limit, cur) ?? 0, dueDay: Number(dueDay) || undefined,
      });
      if (r.sameNameCount > 0 && !nickname) {
        setWarn(`عندك ${r.sameNameCount + 1} زبائن بهذا الاسم. أضف لقباً لكل واحد حتى لا أخلط بينهم.`);
        setTimeout(() => router.back(), 2500);
      } else router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Input label="الاسم" value={name} onChangeText={setName} />
      <Input label="اللقب (مثل: الشيباني)" value={nickname} onChangeText={setNickname} />
      <Input label="الهاتف (للواتساب والدفع من الهاتف)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <Input label="سقف الدين (اختياري)" keyboardType="number-pad" value={limit} onChangeText={setLimit} />
      <Input label="يوم الدفع في الشهر (اختياري)" keyboardType="number-pad" value={dueDay} onChangeText={setDueDay} maxLength={2} />
      {warn ? <Card tone="warn"><T>{warn}</T></Card> : null}
      <ErrorText error={error} />
      <Btn title="احفظ" onPress={save} loading={saving} disabled={!name.trim()} />
    </Screen>
  );
}
