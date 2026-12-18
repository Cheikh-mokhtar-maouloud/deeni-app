// Screen 4: "how much?". The app proposes NO number: the merchant types it, or leaves it for later.
import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, toMro } from '@/format';
import type { Entry } from '@/types';
import { Btn, C, Card, ErrorText, NumPad, Screen, T } from '@/ui';

export default function Price() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [entry, setEntry] = useState<Entry | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getCached<Entry[]>('/api/entries/pending').then((r) => setEntry(r.data.find((e) => e._id === id) ?? null)).catch(() => {});
  }, [id]);

  function onKey(k: string) {
    if (k === '⌫') return setTyped((t) => t.slice(0, -1));
    setTyped((t) => (t + k).replace(/^0+/, '').slice(0, 9));
  }

  async function save() {
    const amount = toMro(typed, cur);
    if (!amount) return setError('اكتب المبلغ');
    setSaving(true);
    try {
      await api.post(`/api/entries/${id}/price`, { amount });
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      {entry ? (
        <Card>
          <T bold size={18}>{entry.partyName}</T>
          <T>{entry.description || entry.items.map((i) => i.text).join('، ')}</T>
        </Card>
      ) : null}
      <T size={44} bold center color={typed ? C.text : C.muted} style={{ marginVertical: 16 }}>
        {typed ? money(toMro(typed, cur), cur) : 'بكم؟'}
      </T>
      <ErrorText error={error} />
      <NumPad onKey={onKey} />
      <Btn title="احفظ" onPress={save} loading={saving} disabled={!typed} />
      <Btn title="أجّل" kind="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
