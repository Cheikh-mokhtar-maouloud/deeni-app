// Manual entry: always available, with or without voice.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { getCached } from '@/api';
import { useAuth } from '@/auth';
import { toMro } from '@/format';
import { saveEntries } from '@/outbox';
import type { Customer } from '@/types';
import { Btn, Card, Chip, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

export default function Manual() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const params = useLocalSearchParams<{ customerId?: string; type?: 'debt' | 'payment' }>();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<string | undefined>(params.customerId);
  const [type, setType] = useState<'debt' | 'payment'>(params.type ?? 'debt');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => { getCached<Customer[]>('/api/customers').then((r) => setCustomers(r.data)).catch(() => {}); }, []));
  const chosen = customers.find((c) => c._id === customerId);

  async function save() {
    setError(null);
    if (!customerId) return setError('اختر الزبون');
    const mro = toMro(amount, cur);
    if (type === 'payment' && !mro) return setError('اكتب مبلغ التسديد');
    if (type === 'debt' && !mro && !description) return setError('اكتب ما أخذه أو المبلغ');
    setSaving(true);
    try {
      const r = await saveEntries([{
        partyId: customerId, type, description,
        items: description ? [{ text: description, amount: mro }] : [],
        amount: mro ?? undefined, source: 'manual',
      }]);
      if (r.queued) setError(null);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Row>
        <Chip label="دين" active={type === 'debt'} onPress={() => setType('debt')} />
        <Chip label="تسديد" active={type === 'payment'} onPress={() => setType('payment')} />
      </Row>
      <Section title="الزبون" />
      {chosen ? (
        <Card onPress={() => setCustomerId(undefined)}><T bold>{chosen.name}</T><T muted size={12}>اضغط للتغيير</T></Card>
      ) : (
        <View>
          <Input placeholder="ابحث بالاسم أو اللقب" value={search} onChangeText={setSearch} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {customers.filter((c) => !search || c.name.includes(search) || c.nicknames.some((n) => n.includes(search))).slice(0, 12)
              .map((c) => <Chip key={c._id} label={c.name} onPress={() => setCustomerId(c._id)} />)}
          </View>
          <Btn small kind="ghost" title="+ زبون جديد" onPress={() => router.push({ pathname: '/customer/new', params: { name: search } })} />
        </View>
      )}
      {type === 'debt' ? <Input label="ماذا أخذ؟" value={description} onChangeText={setDescription} placeholder="خبزة ونص بالجبن" /> : null}
      <Input label={`المبلغ (${cur === 'MRU' ? 'أوقية جديدة' : 'أوقية'})`} keyboardType="number-pad" value={amount} onChangeText={setAmount} placeholder={type === 'debt' ? 'اتركه فارغاً إذا لم تعرف السعر الآن' : ''} />
      <ErrorText error={error} />
      <Btn title="احفظ" onPress={save} loading={saving} />
    </Screen>
  );
}
