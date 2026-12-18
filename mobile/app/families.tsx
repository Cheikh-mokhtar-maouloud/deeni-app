// Screen 17: family account. The father pays for everyone, each member keeps his own details.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, toMro } from '@/format';
import type { Customer } from '@/types';
import { Btn, Card, Chip, Empty, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

type Family = { _id: string; name: string; payerCustomerId?: string; members: { _id: string; name: string; balance: number }[]; total: number };

export default function Families() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [families, setFamilies] = useState<Family[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState('');
  const [payer, setPayer] = useState<string | undefined>();
  const [members, setMembers] = useState<string[]>([]);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFamilies((await getCached<Family[]>('/api/families')).data);
      setCustomers((await getCached<Customer[]>('/api/customers')).data);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function create() {
    setError(null);
    try {
      await api.post('/api/families', { name, payerCustomerId: payer, memberIds: members });
      setName(''); setPayer(undefined); setMembers([]);
      await load();
    } catch (e) { setError((e as Error).message); }
  }
  async function pay(f: Family) {
    const amount = toMro(payAmounts[f._id] ?? '', cur);
    if (!amount) return;
    try {
      await api.post(`/api/families/${f._id}/pay`, { amount });
      setPayAmounts((p) => ({ ...p, [f._id]: '' }));
      await load();
    } catch (e) { setError((e as Error).message); }
  }
  const nameOf = (id?: string) => customers.find((c) => c._id === id)?.name;

  return (
    <Screen onRefresh={load}>
      {!families.length ? <Empty text="لا توجد عائلات بعد" /> : null}
      {families.map((f) => (
        <Card key={f._id}>
          <T bold size={18}>{f.name}</T>
          <T muted size={13}>يدفع: {nameOf(f.payerCustomerId) ?? '—'}</T>
          {f.members.map((m) => (
            <Row key={m._id} style={{ justifyContent: 'space-between' }}>
              <T onPress={() => router.push(`/customer/${m._id}`)}>{m.name}</T>
              <T>{money(m.balance, cur)}</T>
            </Row>
          ))}
          <T bold>المجموع: {money(f.total, cur)}</T>
          <Row>
            <View style={{ flex: 1 }}><Input placeholder="مبلغ التسديد" keyboardType="number-pad" value={payAmounts[f._id] ?? ''} onChangeText={(v) => setPayAmounts((p) => ({ ...p, [f._id]: v }))} /></View>
            <Btn small title="تسديد للعائلة" onPress={() => pay(f)} />
          </Row>
          <T muted size={11}>يُوزَّع التسديد على الأفراد، الأقدم ديناً أولاً.</T>
        </Card>
      ))}

      <Section title="عائلة جديدة" />
      <Input placeholder="اسم العائلة" value={name} onChangeText={setName} />
      <T muted size={13}>من يدفع؟</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 }}>
        {customers.slice(0, 30).map((c) => <Chip key={c._id} label={c.name} active={payer === c._id} onPress={() => setPayer(c._id)} />)}
      </View>
      <T muted size={13}>الأفراد</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 }}>
        {customers.filter((c) => c._id !== payer).slice(0, 30).map((c) => (
          <Chip key={c._id} label={c.name} active={members.includes(c._id)} onPress={() => setMembers((m) => (m.includes(c._id) ? m.filter((x) => x !== c._id) : [...m, c._id]))} />
        ))}
      </View>
      <ErrorText error={error} />
      <Btn title="أنشئ العائلة" onPress={create} disabled={!name || !payer} />
    </Screen>
  );
}
