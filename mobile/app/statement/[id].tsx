// Screen 8: monthly statement, ready for WhatsApp, with the balance carried over from last month.
import { useEffect, useState } from 'react';
import { Share } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { money } from '@/format';
import { Btn, Card, Chip, ErrorText, Row, Screen, T } from '@/ui';

type St = { month: string; openingBalance: number; totalDebts: number; totalPayments: number; closingBalance: number; text: string };

const monthsBack = (n: number) => Array.from({ length: n }, (_, i) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
  return d.toISOString().slice(0, 7);
});

export default function Statement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [month, setMonth] = useState(monthsBack(1)[0]);
  const [st, setSt] = useState<St | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<St>(`/api/customers/${id}/statement?month=${month}`).then(setSt).catch((e) => setError(e.message));
  }, [id, month]);

  async function sendWhatsapp() {
    try {
      const r = await api.post<{ status: string }>(`/api/customers/${id}/whatsapp/statement`, { month });
      setMsg(r.status === 'sent' ? 'أُرسل الكشف على واتساب' : r.status === 'blocked_no_consent' ? 'الزبون لم يوافق بعد على رسائل واتساب' : 'لم يُرسل');
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <Screen>
      <Row style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        {monthsBack(4).map((m) => <Chip key={m} label={m} active={m === month} onPress={() => setMonth(m)} />)}
      </Row>
      <ErrorText error={error} />
      {st ? (
        <>
          <Card>
            <T>الباقي من الشهر السابق: {money(st.openingBalance, cur)}</T>
            <T>ديون هذا الشهر: {money(st.totalDebts, cur)}</T>
            <T>تسديدات هذا الشهر: {money(st.totalPayments, cur)}</T>
            <T bold size={20}>الباقي: {money(st.closingBalance, cur)}</T>
          </Card>
          <Card><T size={13}>{st.text}</T></Card>
          <Btn title="أرسل على واتساب" onPress={sendWhatsapp} />
          <Btn title="شارك النص" kind="secondary" onPress={() => Share.share({ message: st.text })} />
          {msg ? <Card tone="ok"><T>{msg}</T></Card> : null}
        </>
      ) : null}
    </Screen>
  );
}
