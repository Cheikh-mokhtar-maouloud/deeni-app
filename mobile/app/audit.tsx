// Screen 13: audit log. Cannot be deleted. Shows each change: before, after, who and why.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { money, shortDate } from '@/format';
import { Card, Empty, Screen, T } from '@/ui';

type Log = { _id: string; action: string; before?: { amount?: number; description?: string }; after?: { amount?: number; description?: string }; reason?: string; userId?: { name: string }; createdAt: string };
const ACTIONS: Record<string, string> = { create: 'تسجيل', create_pending: 'تسجيل بلا سعر', complete_price: 'إكمال السعر', edit: 'تعديل', void: 'إلغاء' };

export default function Audit() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [logs, setLogs] = useState<Log[]>([]);
  useFocusEffect(useCallback(() => { api.get<Log[]>('/api/entries/audit/log').then(setLogs).catch(() => {}); }, []));

  return (
    <Screen>
      <T muted size={13}>هذا السجل لا يمكن حذفه أو تغييره، حتى من المالك.</T>
      {!logs.length ? <Empty text="لا يوجد شيء بعد" /> : null}
      {logs.map((l) => (
        <Card key={l._id} tone={l.action === 'edit' || l.action === 'void' ? 'warn' : undefined}>
          <T bold>{ACTIONS[l.action] ?? l.action} · {l.userId?.name ?? 'الدفع من الهاتف'}</T>
          <T muted size={12}>{shortDate(l.createdAt)}</T>
          <T>{l.after?.description || l.before?.description}</T>
          {l.action === 'edit' || l.action === 'complete_price' ? (
            <T>المبلغ: {money(l.before?.amount ?? null, cur)} ← {money(l.after?.amount ?? null, cur)}</T>
          ) : l.after?.amount ? <T>المبلغ: {money(l.after.amount, cur)}</T> : null}
          {l.reason ? <T color="#b45309">السبب: {l.reason}</T> : null}
        </Card>
      ))}
    </Screen>
  );
}
