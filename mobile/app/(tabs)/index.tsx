// Screen 1: home. Total owed, entries without price, due dates, last entries, and the big microphone.
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, shortDate } from '@/format';
import { counts, onOutboxChange, readyRecordings, type ReadyRecording } from '@/outbox';
import type { Entry } from '@/types';
import { Btn, C, Card, Row, Screen, Section, T } from '@/ui';

type Dashboard = {
  totalOwed: number | null; badDebtTotal: number | null; customersWithDebt: number; pendingCount: number; unmatchedPayments: number; openDisputes: number;
  dueSoon: { _id: string; name: string; dueDay: number }[]; late: number; suggestBadDebt: { _id: string; name: string; balance: number }[];
};

export default function Home() {
  const { merchant, user } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [d, setD] = useState<Dashboard | null>(null);
  const [recent, setRecent] = useState<Entry[]>([]);
  const [offline, setOffline] = useState(false);
  const [box, setBox] = useState({ entries: 0, audio: 0, ready: 0 });
  const [ready, setReady] = useState<ReadyRecording[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [a, b] = await Promise.all([getCached<Dashboard>('/api/dashboard'), getCached<Entry[]>('/api/entries/recent')]);
      setD(a.data);
      setRecent(b.data);
      setOffline(a.offline);
    } catch {
      setOffline(true);
    }
    setBox(await counts());
    setReady(await readyRecordings());
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => onOutboxChange(() => { void counts().then(setBox); void readyRecordings().then(setReady); }), []);

  return (
    <View style={{ flex: 1 }}>
      <Screen onRefresh={load} refreshing={refreshing}>
        <T muted>{merchant?.shopName || 'دكاني'} · {user?.name}</T>
        {offline ? <Card tone="warn"><T>لا يوجد إنترنت. التسجيل يعمل، وسيُرسل كل شيء حين يعود الاتصال.</T></Card> : null}

        {d?.totalOwed !== null && d?.totalOwed !== undefined ? (
          <Card style={{ backgroundColor: C.green, borderColor: C.green }}>
            <T color="#d1fae5">مجموع الديون عند الزبائن</T>
            <T size={32} bold color="#fff">{money(d.totalOwed, cur)}</T>
            <T color="#d1fae5" size={13}>{d.customersWithDebt} زبوناً عليهم دين</T>
          </Card>
        ) : null}

        {box.entries + box.audio > 0 ? (
          <Card tone="warn"><T>تنتظر الإنترنت: {box.entries} قيود و{box.audio} تسجيلات</T></Card>
        ) : null}
        {ready.map((r) => (
          <Card key={r.id} tone="ok" onPress={() => router.push({ pathname: '/confirm', params: { readyId: r.id } })}>
            <T bold>تسجيل جاهز للتأكيد</T>
            <T muted size={13}>{shortDate(r.recordedAt)} · «{r.result.transcript}»</T>
          </Card>
        ))}

        {d && d.pendingCount > 0 ? (
          <Card tone="warn" onPress={() => router.push('/(tabs)/pending')}>
            <T bold>عندك {d.pendingCount} قيود بلا سعر</T>
            <T muted size={13}>لا تدخل في الحسابات حتى تكمّلها</T>
          </Card>
        ) : null}
        {d && d.unmatchedPayments > 0 ? (
          <Card tone="warn" onPress={() => router.push('/payments')}><T bold>{d.unmatchedPayments} دفعات من الهاتف تنتظر: لمن هي؟</T></Card>
        ) : null}
        {d && d.openDisputes > 0 ? (
          <Card tone="danger" onPress={() => router.push('/disputes')}><T bold>{d.openDisputes} زبائن أبلغوا عن خطأ</T></Card>
        ) : null}

        {d && (d.dueSoon.length > 0 || d.late > 0) ? (
          <>
            <Section title="مواعيد الدفع" />
            {d.dueSoon.map((c) => (
              <Card key={c._id} onPress={() => router.push(`/customer/${c._id}`)}><T>{c.name} · يوم {c.dueDay}</T></Card>
            ))}
            {d.late > 0 ? <Card tone="danger" onPress={() => router.push({ pathname: '/(tabs)/customers', params: { filter: 'late' } })}><T>{d.late} زبائن تأخروا عن موعدهم</T></Card> : null}
          </>
        ) : null}

        <Section title="آخر القيود" />
        {recent.slice(0, 8).map((e) => (
          <Card key={e._id} onPress={() => router.push(`/customer/${e.partyId}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T bold>{e.partyName}</T>
                <T muted size={13}>{e.type === 'payment' ? 'تسديد' : e.description} · {shortDate(e.occurredAt)}</T>
              </View>
              <T bold color={e.type === 'payment' ? C.green : e.status === 'pending_price' ? C.amber : C.text}>
                {e.status === 'pending_price' ? 'بكم؟' : `${e.type === 'payment' ? '−' : '+'}${money(e.amount, cur)}`}
              </T>
            </Row>
          </Card>
        ))}
        <Btn title="إدخال باليد" kind="secondary" onPress={() => router.push('/manual')} />
      </Screen>

      <Pressable
        onPress={() => router.push('/record')}
        style={({ pressed }) => ({
          position: 'absolute', bottom: 24, alignSelf: 'center', width: 84, height: 84, borderRadius: 42, backgroundColor: C.green,
          alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8,
        })}
      >
        <Text style={{ fontSize: 36, color: '#fff' }}>🎤</Text>
      </Pressable>
    </View>
  );
}
