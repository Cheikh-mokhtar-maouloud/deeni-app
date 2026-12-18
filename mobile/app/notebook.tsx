// Screen 16: moving the old paper notebook. Nothing enters the books until the merchant confirms each line.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, toMro } from '@/format';
import { saveEntries } from '@/outbox';
import type { Customer } from '@/types';
import { Btn, C, Card, Chip, ErrorText, Input, Row, Screen, T } from '@/ui';

type Line = { name: string; text: string; amount: number | null; readable: boolean; typed?: string; customerId?: string; done?: boolean };

export default function Notebook() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [lines, setLines] = useState<Line[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCustomers = useCallback(async () => { try { setCustomers((await getCached<Customer[]>('/api/customers')).data); } catch {} }, []);
  useFocusEffect(useCallback(() => { void loadCustomers(); }, [loadCustomers]));

  async function pick(camera: boolean) {
    setError(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
    if (camera) {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return setError('اسمح باستعمال الكاميرا');
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled || !r.assets[0]) return;
    setLoading(true);
    try {
      const a = r.assets[0];
      const form = new FormData();
      form.append('image', { uri: a.uri, name: 'page.jpg', type: a.mimeType ?? 'image/jpeg' } as unknown as Blob);
      const res = await api.upload<{ lines: Line[] }>('/api/voice/notebook', form);
      setLines(res.lines.map((l) => ({ ...l, customerId: customers.find((c) => c.name === l.name)?._id })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const update = (i: number, p: Partial<Line>) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...p } : l)));

  async function confirmLine(i: number) {
    const l = lines[i];
    let customerId = l.customerId;
    if (!customerId) {
      const r = await api.post<{ customer: Customer }>('/api/customers', { name: l.name });
      customerId = r.customer._id;
      await loadCustomers();
    }
    // The amount is the merchant's: the one read from the photo that he confirms, or the one he types.
    const amount = l.typed ? toMro(l.typed, cur) : l.amount;
    if (!amount) return setError(`اكتب مبلغ ${l.name}`);
    await saveEntries([{ partyId: customerId, type: 'debt', description: l.text || 'من الدفتر القديم', amount, source: 'notebook' }]);
    update(i, { done: true, customerId });
  }

  return (
    <Screen>
      <T muted size={13}>صوّر صفحة من الدفتر. أقرأها لك، ثم تؤكد كل سطر بنفسك. الرقم غير الواضح تكتبه أنت.</T>
      <Row>
        <View style={{ flex: 1 }}><Btn title="📷 صوّر الصفحة" onPress={() => pick(true)} loading={loading} /></View>
        <View style={{ flex: 1 }}><Btn title="من الصور" kind="secondary" onPress={() => pick(false)} /></View>
      </Row>
      <ErrorText error={error} />
      {lines.map((l, i) => (
        <Card key={i} tone={l.done ? 'ok' : !l.readable || l.amount === null ? 'warn' : undefined}>
          <T bold>{l.name}</T>
          <T muted>{l.text}</T>
          {!l.done ? (
            <>
              {!l.customerId ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 }}>
                  {customers.filter((c) => c.name.includes(l.name.split(' ')[0] ?? '')).slice(0, 5).map((c) => (
                    <Chip key={c._id} label={c.name} onPress={() => update(i, { customerId: c._id })} />
                  ))}
                  <T muted size={12}>أو سيُنشأ زبون جديد باسم «{l.name}»</T>
                </View>
              ) : <T color={C.green} size={13}>الزبون: {customers.find((c) => c._id === l.customerId)?.name}</T>}
              {l.amount !== null && l.readable ? <T bold>المبلغ المقروء: {money(l.amount, cur)}</T> : <T color={C.amber}>الرقم غير واضح، اكتبه أنت</T>}
              <Input placeholder={l.amount ? 'صحّح المبلغ إذا كان خطأ' : 'المبلغ'} keyboardType="number-pad" value={l.typed ?? ''} onChangeText={(v) => update(i, { typed: v })} />
              <Btn small title="أكّد هذا السطر" onPress={() => { void confirmLine(i).catch((e) => setError(e.message)); }} disabled={!l.typed && (l.amount === null || !l.readable)} />
            </>
          ) : <T color={C.green}>✓ أُضيف</T>}
        </Card>
      ))}
    </Screen>
  );
}
