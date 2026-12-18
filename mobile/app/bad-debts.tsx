// Screen 18: bad debts. Separate from the real total, never deleted, and the customer can come back.
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money } from '@/format';
import type { Customer } from '@/types';
import { Btn, Card, Empty, Screen, Section, T } from '@/ui';

type Dash = { badDebtTotal: number | null; suggestBadDebt: { _id: string; name: string; balance: number }[] };

export default function BadDebts() {
  const { merchant, can } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [list, setList] = useState<Customer[]>([]);
  const [dash, setDash] = useState<Dash | null>(null);
  const load = useCallback(async () => {
    try {
      setList((await getCached<Customer[]>('/api/customers?status=bad_debt')).data);
      setDash((await getCached<Dash>('/api/dashboard')).data);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function move(id: string, back: boolean) {
    await api.post(`/api/customers/${id}/${back ? 'restore' : 'bad-debt'}`);
    await load();
  }

  return (
    <Screen onRefresh={load}>
      {dash?.badDebtTotal !== null && dash?.badDebtTotal !== undefined ? (
        <Card tone="danger"><T>مجموع الديون الميؤوس منها</T><T bold size={24}>{money(dash.badDebtTotal, cur)}</T><T muted size={12}>غير محسوبة في مجموع الديون الحقيقي</T></Card>
      ) : null}
      {!list.length ? <Empty text="لا توجد ديون ميؤوس منها" /> : null}
      {list.map((c) => (
        <Card key={c._id} onPress={() => router.push(`/customer/${c._id}`)}>
          <T bold>{c.name}</T>
          {c.balance !== undefined ? <T>{money(c.balance, cur)}</T> : null}
          {can('manageCustomers') ? <Btn small kind="secondary" title="رجع ودفع؟" onPress={() => move(c._id, true)} /> : null}
        </Card>
      ))}
      {dash?.suggestBadDebt.length ? (
        <>
          <Section title={`لم يدفعوا منذ ${merchant?.settings.badDebtSuggestAfterDays ?? 90} يوماً`} />
          {dash.suggestBadDebt.map((c) => (
            <Card key={c._id} tone="warn">
              <T bold>{c.name} · {money(c.balance, cur)}</T>
              {can('manageCustomers') ? <Btn small kind="ghost" title="انقله إلى الميؤوس منها" onPress={() => move(c._id, false)} /> : null}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
