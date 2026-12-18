// Screen 7: a customer's account. Day by day: what he took, how much, when he paid.
import { useCallback, useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { createAudioPlayer } from 'expo-audio';
import { api, API_URL, authHeaders, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, shortDate, toMro } from '@/format';
import type { Customer, Entry } from '@/types';
import { Btn, C, Card, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

type Data = { customer: Customer; entries: Entry[]; portalUrl: string };

export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { merchant, can } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [newAmount, setNewAmount] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setData((await getCached<Data>(`/api/customers/${id}`)).data); } catch (e) { setError((e as Error).message); }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!data) return <Screen><ErrorText error={error} /></Screen>;
  const { customer: c, entries } = data;

  async function whatsapp(type: 'reminder' | 'consent_request') {
    setMsg(null);
    try {
      const r = await api.post<{ status: string }>(`/api/customers/${id}/whatsapp/${type}`);
      setMsg(r.status === 'sent' ? 'أُرسلت الرسالة' : r.status === 'blocked_no_consent' ? 'لم يوافق الزبون بعد على رسائل واتساب. أرسل له طلب الموافقة أولاً.' : 'لم تُرسل الرسالة');
    } catch (e) { setMsg((e as Error).message); }
  }

  async function saveEdit(voidIt = false) {
    if (!editing) return;
    setError(null);
    try {
      if (voidIt) await api.post(`/api/entries/${editing._id}/void`, { reason });
      else await api.patch(`/api/entries/${editing._id}`, { amount: toMro(newAmount, cur), reason });
      setEditing(null); setNewAmount(''); setReason('');
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  function play(e: Entry) {
    if (!e.audioUrl) return;
    const p = createAudioPlayer({ uri: `${API_URL}${e.audioUrl}`, headers: authHeaders() });
    p.play();
  }

  function badDebt() {
    Alert.alert('دين ميؤوس منه؟', 'سيُنقل إلى قائمة منفصلة ولن يُحذف. يمكنك إرجاعه متى دفع.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'نعم', onPress: async () => { await api.post(`/api/customers/${id}/${c.status === 'bad_debt' ? 'restore' : 'bad-debt'}`); await load(); } },
    ]);
  }

  // Group the entries by day.
  const days: Record<string, Entry[]> = {};
  entries.forEach((e) => { const k = new Date(e.occurredAt).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' }); (days[k] ||= []).push(e); });

  return (
    <Screen onRefresh={load}>
      <Card>
        <T bold size={22}>{c.name}</T>
        {c.nicknames.length ? <T muted>{c.nicknames.join('، ')}</T> : null}
        {c.balance !== undefined ? <T size={30} bold color={c.balance > 0 ? C.text : C.green}>{money(c.balance, cur)}</T> : null}
        <T muted size={13}>
          {c.creditLimit ? `السقف: ${money(c.creditLimit, cur)}` : 'بلا سقف'} · {c.dueDay ? `موعد الدفع: يوم ${c.dueDay}` : 'بلا موعد'}
        </T>
        {c.status === 'bad_debt' ? <T color={C.red}>في قائمة الديون الميؤوس منها</T> : null}
      </Card>

      <Row>
        <View style={{ flex: 1 }}><Btn title="تسديد" onPress={() => router.push({ pathname: '/manual', params: { customerId: id, type: 'payment' } })} /></View>
        <View style={{ flex: 1 }}><Btn title="دين" kind="secondary" onPress={() => router.push({ pathname: '/manual', params: { customerId: id, type: 'debt' } })} /></View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}><Btn small kind="secondary" title="تذكير واتساب" onPress={() => whatsapp('reminder')} /></View>
        <View style={{ flex: 1 }}><Btn small kind="secondary" title="كشف الحساب" onPress={() => router.push(`/statement/${id}`)} /></View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}><Btn small kind="ghost" title="رابط «دينك»" onPress={() => Share.share({ message: `دينك عندنا: ${data.portalUrl}` })} /></View>
        {c.whatsappConsent?.status !== 'accepted' ? (
          <View style={{ flex: 1 }}><Btn small kind="ghost" title="طلب موافقة واتساب" onPress={() => whatsapp('consent_request')} /></View>
        ) : null}
      </Row>
      {msg ? <Card tone="ok"><T>{msg}</T></Card> : null}

      {editing ? (
        <Card tone="warn">
          <T bold>تعديل: {editing.description || 'تسديد'} ({money(editing.amount, cur)})</T>
          <Input label="المبلغ الصحيح" keyboardType="number-pad" value={newAmount} onChangeText={setNewAmount} />
          <Input label="سبب التعديل (إلزامي)" value={reason} onChangeText={setReason} />
          <ErrorText error={error} />
          <Btn title="احفظ التعديل" onPress={() => saveEdit(false)} disabled={!reason || !newAmount} />
          <Btn title="ألغِ هذا القيد" kind="danger" onPress={() => saveEdit(true)} disabled={!reason} />
          <Btn title="رجوع" kind="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : null}

      {Object.entries(days).map(([day, list]) => (
        <View key={day}>
          <Section title={day} />
          {list.map((e) => (
            <Card key={e._id} tone={e.status === 'pending_price' ? 'warn' : undefined} style={{ opacity: e.status === 'voided' ? 0.45 : 1 }}
              onPress={e.status === 'pending_price' ? () => router.push(`/price/${e._id}`) : e.status === 'confirmed' && can('editEntries') ? () => setEditing(e) : undefined}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T bold>{e.type === 'payment' ? 'تسديد' : e.description}</T>
                  <T muted size={12}>
                    {shortDate(e.occurredAt)}
                    {typeof e.createdBy === 'object' && e.createdBy ? ` · سجّله ${e.createdBy.name}` : ''}
                    {e.status === 'voided' ? ' · ملغى' : ''}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold color={e.type === 'payment' ? C.green : e.status === 'pending_price' ? C.amber : C.text}>
                    {e.status === 'pending_price' ? 'بكم؟' : `${e.type === 'payment' ? '−' : '+'}${money(e.amount, cur)}`}
                  </T>
                  {e.balanceAfter !== null && e.status === 'confirmed' ? <T muted size={11}>الباقي {money(e.balanceAfter, cur)}</T> : null}
                </View>
              </Row>
              {e.audioUrl ? <Btn small kind="ghost" title="▶ اسمع التسجيل" onPress={() => play(e)} /> : null}
            </Card>
          ))}
        </View>
      ))}
      {can('manageCustomers') ? <Btn title={c.status === 'bad_debt' ? 'رجع ودفع؟ أعده إلى الحسابات' : 'نقل إلى الديون الميؤوس منها'} kind="ghost" onPress={badDebt} /> : null}
    </Screen>
  );
}
