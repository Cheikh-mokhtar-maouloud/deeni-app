// Screen 22: customer consent. The first WhatsApp message asks for it, so the shop's number is not reported as spam.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api, getCached } from '@/api';
import type { Customer } from '@/types';
import { Btn, C, Card, Chip, Row, Screen, T } from '@/ui';

const STATES = { accepted: 'وافق', pending: 'لم يرد', refused: 'رفض', not_asked: 'لم يُسأل' } as const;
type S = keyof typeof STATES;

export default function Consent() {
  const [list, setList] = useState<Customer[]>([]);
  const [filter, setFilter] = useState<S | ''>('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => { try { setList((await getCached<Customer[]>('/api/customers')).data); } catch {} }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const st = (c: Customer): S => (c.whatsappConsent?.status ?? 'not_asked') as S;
  const counts = Object.fromEntries((Object.keys(STATES) as S[]).map((k) => [k, list.filter((c) => st(c) === k).length]));

  async function ask(c: Customer) {
    const r = await api.post<{ status: string }>(`/api/customers/${c._id}/whatsapp/consent_request`);
    setMsg(r.status === 'sent' ? `أُرسل طلب الموافقة إلى ${c.name}` : `لم يُرسل إلى ${c.name} (تحقق من رقمه وإعداد واتساب)`);
    await load();
  }

  return (
    <Screen onRefresh={load}>
      <Row style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <Chip label={`الكل ${list.length}`} active={!filter} onPress={() => setFilter('')} />
        {(Object.keys(STATES) as S[]).map((k) => <Chip key={k} label={`${STATES[k]} ${counts[k]}`} active={filter === k} onPress={() => setFilter(k)} />)}
      </Row>
      {msg ? <Card tone="ok"><T>{msg}</T></Card> : null}
      {list.filter((c) => !filter || st(c) === filter).map((c) => (
        <Card key={c._id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold>{c.name}</T>
            <T color={st(c) === 'accepted' ? C.green : st(c) === 'refused' ? C.red : C.muted}>{STATES[st(c)]}</T>
          </Row>
          {!c.phone ? <T muted size={12}>لا يوجد رقم هاتف</T> : st(c) === 'not_asked' || st(c) === 'pending' ? (
            <Btn small kind="secondary" title={st(c) === 'pending' ? 'أعد الطلب' : 'اطلب الموافقة'} onPress={() => ask(c)} />
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
