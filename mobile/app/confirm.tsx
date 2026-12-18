// Screen 3 (confirmation) + screen 5 ("who is this nickname?"). Nothing is saved before the merchant confirms.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import { money, toMro } from '@/format';
import { readyRecordings, removeReady, saveEntries } from '@/outbox';
import { takePendingVoice } from '@/session';
import type { Customer, Item, Proposal, VoiceResult, Warning } from '@/types';
import { Btn, C, Card, Chip, Empty, ErrorText, Input, Loading, Row, Screen, Section, T } from '@/ui';

type Draft = Proposal & { typed: Record<number, string>; skip: boolean; saveNickname: boolean; warnings: Warning[] };

const WARN_TEXT: Record<Warning['code'], (w: Warning, cur: 'MRO' | 'MRU') => string> = {
  unusual_amount: (w, cur) => `المبلغ أكبر بكثير من المعتاد لهذا الزبون (عادة ${money(w.usual, cur)}). هل هو صحيح؟`,
  over_limit: (w, cur) => `سيتجاوز السقف (${money(w.limit, cur)})`,
  bad_debt_customer: () => 'هذا الزبون في قائمة الديون الميؤوس منها',
  payment_exceeds_balance: (w, cur) => `التسديد أكبر من دينه (${money(w.balance, cur)})`,
};

export default function Confirm() {
  const { merchant } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const { readyId } = useLocalSearchParams<{ readyId?: string }>();
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      let v: VoiceResult | null = null;
      if (readyId) v = (await readyRecordings()).find((r) => r.id === readyId)?.result ?? null;
      else v = takePendingVoice();
      setVoice(v);
      setDrafts((v?.entries ?? []).map((p) => ({ ...p, typed: {}, skip: false, saveNickname: false, warnings: [] })));
    })();
  }, [readyId]);

  // Reloaded when coming back from "new customer".
  useFocusEffect(useCallback(() => {
    getCached<Customer[]>('/api/customers').then((r) => setCustomers(r.data)).catch(() => {});
  }, []));

  const byId = useMemo(() => Object.fromEntries(customers.map((c) => [c._id, c])), [customers]);

  // Items with the amounts the merchant typed on this screen.
  const itemsOf = (d: Draft): Item[] => d.items.map((it, i) => ({ text: it.text, amount: it.amount ?? toMro(d.typed[i] ?? '', cur) }));
  const amountOf = (d: Draft): number | null => {
    if (d.amount !== null && !d.needsPrice) return d.amount;
    const items = itemsOf(d);
    if (!items.length || items.some((i) => i.amount === null)) return null;
    return items.reduce((s, i) => s + (i.amount ?? 0), 0);
  };

  // Warnings (unusual amount, over the limit...) are checked each time an amount changes.
  const amountsKey = drafts.map((d) => `${d.customerId}:${amountOf(d)}`).join('|');
  useEffect(() => {
    drafts.forEach((d, idx) => {
      const amount = amountOf(d);
      if (!d.customerId || !amount) return;
      api.post<{ warnings: Warning[] }>('/api/entries/check', { partyId: d.customerId, type: d.type, amount })
        .then((r) => setDrafts((all) => all.map((x, i) => (i === idx ? { ...x, warnings: r.warnings } : x))))
        .catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountsKey]);

  // Read the confirmation aloud for merchants who do not read.
  useEffect(() => {
    if (!merchant?.settings.readConfirmationAloud || !drafts.length) return;
    const text = drafts.map((d) => {
      const name = d.customerId ? byId[d.customerId]?.name ?? d.customerSaid : d.customerSaid;
      const a = amountOf(d);
      return a ? `${name}، ${cur === 'MRU' ? a / 10 : a}، صحيح؟` : `${name}، بكم؟`;
    }).join('. ');
    Speech.speak(text, { language: 'ar' });
    return () => { Speech.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts.length, customers.length]);

  const update = (i: number, patch: Partial<Draft>) => setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  async function confirmAll() {
    setError(null);
    const toSave = drafts.filter((d) => !d.skip);
    if (toSave.some((d) => !d.customerId)) return setError('اختر الزبون لكل قيد، أو اضغط «تجاهل»');
    if (toSave.some((d) => d.type === 'payment' && amountOf(d) === null)) return setError('التسديد يحتاج مبلغاً');
    setSaving(true);
    try {
      for (const d of toSave) {
        if (d.saveNickname && d.customerSaid && d.customerId) {
          await api.post('/api/dictionary', { kind: 'nickname', phrase: d.customerSaid, customerId: d.customerId }).catch(() => {});
        }
      }
      // Entries with a missing price are saved as "no price": they do not count until the merchant gives the amount.
      await saveEntries(toSave.map((d) => {
        const amount = amountOf(d);
        return {
          partyId: d.customerId!,
          type: d.type,
          items: itemsOf(d),
          amount: amount ?? undefined,
          source: 'voice',
          audioUrl: voice?.audioUrl,
          transcript: voice?.transcript,
        };
      }));
      if (readyId) await removeReady(readyId);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!voice) return <Screen><Empty text="لا يوجد تسجيل" /></Screen>;
  if (!customers.length && drafts.some((d) => d.customerId)) return <Loading />;

  const filtered = customers.filter((c) => !search || c.name.includes(search) || c.nicknames.some((n) => n.includes(search))).slice(0, 8);

  return (
    <Screen>
      <Card><T muted size={13}>ما فهمته:</T><T>«{voice.transcript}»</T></Card>
      {!drafts.length ? <Empty text="لم أجد قيداً في كلامك. أعد التسجيل أو استعمل الإدخال باليد." /> : null}

      {drafts.map((d, i) => {
        const c = d.customerId ? byId[d.customerId] : null;
        const amount = amountOf(d);
        const before = c?.balance;
        const after = before !== undefined && amount ? before + (d.type === 'payment' ? -amount : amount) : undefined;
        return (
          <Card key={i} style={{ opacity: d.skip ? 0.5 : 1 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T bold size={18}>{c ? c.name : `من هو «${d.customerSaid}»؟`}</T>
              <T color={d.type === 'payment' ? C.green : C.text}>{d.type === 'payment' ? 'تسديد' : 'دين'}</T>
            </Row>

            {!c ? (
              <View style={{ marginTop: 8 }}>
                <Input placeholder="ابحث عن الزبون" value={search} onChangeText={setSearch} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {filtered.map((x) => <Chip key={x._id} label={x.name} onPress={() => update(i, { customerId: x._id, saveNickname: x.name !== d.customerSaid })} />)}
                </View>
                <Btn small kind="ghost" title="+ زبون جديد" onPress={() => router.push({ pathname: '/customer/new', params: { name: d.customerSaid } })} />
              </View>
            ) : d.saveNickname ? (
              <T muted size={12}>سأحفظ «{d.customerSaid}» في القاموس، ولن أسألك عنه مرة أخرى.</T>
            ) : null}

            {d.items.map((it, j) => (
              <Row key={j} style={{ justifyContent: 'space-between', marginTop: 8 }}>
                <T style={{ flex: 1 }}>{it.text}</T>
                {it.amount !== null ? (
                  <T bold>{money(it.amount, cur)}</T>
                ) : (
                  <View style={{ width: 130 }}>
                    <Input placeholder="بكم؟" keyboardType="number-pad" value={d.typed[j] ?? ''} onChangeText={(v) => update(i, { typed: { ...d.typed, [j]: v } })} style={{ borderColor: C.amber }} />
                  </View>
                )}
              </Row>
            ))}

            <View style={{ borderTopWidth: 1, borderColor: C.border, marginTop: 8, paddingTop: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T bold>المجموع</T>
                <T bold size={22} color={amount ? C.text : C.amber}>{amount ? money(amount, cur) : 'بكم؟'}</T>
              </Row>
              {before !== undefined && after !== undefined ? (
                <T muted size={13}>الرصيد: {money(before, cur)} ← {money(after, cur)}</T>
              ) : null}
              {!amount && d.type === 'debt' ? <T muted size={12}>بدون مبلغ سيُحفظ في «بلا سعر» ولن يدخل في الحساب.</T> : null}
              {d.totalMismatch ? <T color={C.amber} size={13}>المجموع الذي قلته يختلف عن جمع الأجزاء. سأستعمل المجموع الذي قلته.</T> : null}
              {d.warnings.map((w) => <T key={w.code} color={C.red} size={13}>⚠ {WARN_TEXT[w.code](w, cur)}</T>)}
            </View>
            <Btn small kind="ghost" title={d.skip ? 'لا تتجاهل' : 'تجاهل هذا القيد'} onPress={() => update(i, { skip: !d.skip })} />
          </Card>
        );
      })}

      <ErrorText error={error} />
      {drafts.length ? <Btn title="صحيح، احفظ" onPress={confirmAll} loading={saving} /> : null}
      <Btn title="أعد التسجيل" kind="secondary" onPress={() => router.replace('/record')} />
      <Section title="" />
    </Screen>
  );
}
