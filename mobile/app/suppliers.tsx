// Screen 19: suppliers. What customers owe you, what you owe suppliers, and the net.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { money, toMro } from '@/format';
import { saveEntries } from '@/outbox';
import { Btn, C, Card, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

type Supplier = { _id: string; name: string; phone?: string; balance: number };
type Data = { suppliers: Supplier[]; owedToMe: number; iOwe: number; net: number };

export default function Suppliers() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [data, setData] = useState<Data | null>(null);
  const [name, setName] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { try { setData(await api.get<Data>('/api/suppliers')); } catch (e) { setError((e as Error).message); } }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function add() {
    await api.post('/api/suppliers', { name });
    setName('');
    await load();
  }
  async function record(s: Supplier, type: 'debt' | 'payment') {
    const amount = toMro(amounts[s._id] ?? '', cur);
    if (!amount) return;
    await saveEntries([{ partyType: 'supplier', partyId: s._id, type, amount, description: type === 'debt' ? 'بضاعة بالدين' : 'دفعت للمورّد' }]);
    setAmounts((a) => ({ ...a, [s._id]: '' }));
    await load();
  }

  return (
    <Screen onRefresh={load}>
      <ErrorText error={error} />
      {data ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}><T>لك عند الزبائن</T><T bold>{money(data.owedToMe, cur)}</T></Row>
          <Row style={{ justifyContent: 'space-between' }}><T>عليك للمورّدين</T><T bold color={C.red}>{money(data.iOwe, cur)}</T></Row>
          <Row style={{ justifyContent: 'space-between', borderTopWidth: 1, borderColor: C.border, marginTop: 6, paddingTop: 6 }}>
            <T bold>الصافي</T><T bold size={20} color={data.net >= 0 ? C.green : C.red}>{money(data.net, cur)}</T>
          </Row>
        </Card>
      ) : null}
      {data?.suppliers.map((s) => (
        <Card key={s._id}>
          <Row style={{ justifyContent: 'space-between' }}><T bold>{s.name}</T><T bold>{money(s.balance, cur)}</T></Row>
          <Input placeholder="المبلغ" keyboardType="number-pad" value={amounts[s._id] ?? ''} onChangeText={(v) => setAmounts((a) => ({ ...a, [s._id]: v }))} />
          <Row>
            <View style={{ flex: 1 }}><Btn small kind="secondary" title="أخذت بضاعة بالدين" onPress={() => record(s, 'debt')} /></View>
            <View style={{ flex: 1 }}><Btn small title="دفعت له" onPress={() => record(s, 'payment')} /></View>
          </Row>
        </Card>
      ))}
      <Section title="مورّد جديد" />
      <Input placeholder="اسم المورّد" value={name} onChangeText={setName} />
      <Btn title="أضف" onPress={add} disabled={!name.trim()} />
    </Screen>
  );
}
