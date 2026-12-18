// Reports sent by customers from their page ("there is a mistake?").
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { money, shortDate } from '@/format';
import { Btn, Card, Empty, Screen, T } from '@/ui';

type Dispute = { _id: string; customerId: { _id: string; name: string }; entryId?: { description: string; amount: number }; message: string; status: 'open' | 'resolved'; createdAt: string };

export default function Disputes() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [list, setList] = useState<Dispute[]>([]);
  const load = useCallback(async () => { try { setList(await api.get<Dispute[]>('/api/disputes')); } catch {} }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen onRefresh={load}>
      {!list.length ? <Empty text="لا توجد بلاغات" /> : null}
      {list.map((d) => (
        <Card key={d._id} tone={d.status === 'open' ? 'danger' : undefined} onPress={() => router.push(`/customer/${d.customerId._id}`)}>
          <T bold>{d.customerId.name}</T>
          <T muted size={12}>{shortDate(d.createdAt)}</T>
          {d.entryId ? <T>على: {d.entryId.description || 'تسديد'} ({money(d.entryId.amount, cur)})</T> : null}
          <T>«{d.message}»</T>
          {d.status === 'open' ? <Btn small kind="secondary" title="تمت المعالجة" onPress={async () => { await api.post(`/api/disputes/${d._id}/resolve`); await load(); }} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
