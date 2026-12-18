// Screen 20: payments from the phone (Bankily, Masrvi, Sedad). An unknown sender: the app asks, it never guesses.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, shortDate } from '@/format';
import type { Customer } from '@/types';
import { Card, Chip, Empty, Input, Screen, T } from '@/ui';

type Payment = { _id: string; provider: string; senderPhone?: string; amount: number; status: 'matched' | 'needs_merchant' | 'ignored'; customerId?: { name: string }; createdAt: string };
const PROVIDERS: Record<string, string> = { bankily: 'بنكيلي', masrvi: 'مصرفي', sedad: 'سداد', other: 'أخرى' };

export default function Payments() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [list, setList] = useState<Payment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    try {
      setList(await api.get<Payment[]>('/api/payments'));
      setCustomers((await getCached<Customer[]>('/api/customers')).data);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function assign(p: Payment, customerId: string) {
    await api.post(`/api/payments/${p._id}/assign`, { customerId });
    await load();
  }

  return (
    <Screen onRefresh={load}>
      <Card tone="warn"><T size={13}>يحتاج هذا إلى اتفاق مع بنكيلي ومصرفي وسداد لربط حساب الدكان. حين يصل الربط، تظهر الدفعات هنا وحدها.</T></Card>
      {!list.length ? <Empty text="لا توجد دفعات بعد" /> : null}
      {list.map((p) => (
        <Card key={p._id} tone={p.status === 'needs_merchant' ? 'warn' : 'ok'}>
          <T bold>{money(p.amount, cur)} · {PROVIDERS[p.provider] ?? p.provider}</T>
          <T muted size={12}>{shortDate(p.createdAt)} · من {p.senderPhone ?? 'رقم مجهول'}</T>
          {p.status === 'matched' ? <T>سُجّل لـ {p.customerId?.name}</T> : (
            <View>
              <T bold>لمن هذه الدفعة؟</T>
              <Input placeholder="ابحث عن الزبون" value={search} onChangeText={setSearch} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {customers.filter((c) => !search || c.name.includes(search)).slice(0, 10).map((c) => <Chip key={c._id} label={c.name} onPress={() => assign(p, c._id)} />)}
              </View>
            </View>
          )}
        </Card>
      ))}
    </Screen>
  );
}
