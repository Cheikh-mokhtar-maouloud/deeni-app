// Screen 10: dictionary. Old or new ouguiya, nicknames, and the merchant's own words.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api, getCached } from '@/api';
import { useAuth } from '@/auth';
import type { Customer } from '@/types';
import { Btn, Card, Chip, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

type Word = { _id: string; kind: 'nickname' | 'word'; phrase: string; customerId?: string; meaning?: string };
const MEANINGS = [{ k: 'debt', l: 'دين (زيد)' }, { k: 'payment', l: 'تسديد (خلّص)' }, { k: 'reduce', l: 'نقّص' }];

export default function Dictionary() {
  const { merchant, refresh, user } = useAuth();
  const [words, setWords] = useState<Word[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [phrase, setPhrase] = useState('');
  const [meaning, setMeaning] = useState('debt');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setWords((await getCached<Word[]>('/api/dictionary')).data);
      setCustomers((await getCached<Customer[]>('/api/customers')).data);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function setCurrency(c: 'MRO' | 'MRU') {
    await api.patch('/api/account/merchant', { currencyDisplay: c });
    await refresh();
  }
  async function addWord() {
    setError(null);
    try {
      await api.post('/api/dictionary', { kind: 'word', phrase, meaning });
      setPhrase('');
      await load();
    } catch (e) { setError((e as Error).message); }
  }
  async function remove(id: string) {
    await api.del(`/api/dictionary/${id}`);
    await load();
  }
  const name = (id?: string) => customers.find((c) => c._id === id)?.name ?? '';

  return (
    <Screen>
      <Section title="العملة التي تتكلم بها" />
      <Row>
        <Chip label="الأوقية القديمة" active={merchant?.currencyDisplay === 'MRO'} onPress={() => user?.role === 'owner' && setCurrency('MRO')} />
        <Chip label="الأوقية الجديدة" active={merchant?.currencyDisplay === 'MRU'} onPress={() => user?.role === 'owner' && setCurrency('MRU')} />
      </Row>
      <T muted size={12}>إذا اخترت الجديدة وقلت «50»، أفهمها 50 أوقية جديدة (500 قديمة).</T>

      <Section title="الألقاب" />
      {words.filter((w) => w.kind === 'nickname').map((w) => (
        <Card key={w._id}><Row style={{ justifyContent: 'space-between' }}><T>«{w.phrase}» = {name(w.customerId)}</T><Btn small kind="ghost" title="حذف" onPress={() => remove(w._id)} /></Row></Card>
      ))}
      <T muted size={12}>تُضاف الألقاب تلقائياً حين تجيب على سؤال «من هو؟».</T>

      <Section title="كلماتك" />
      {words.filter((w) => w.kind === 'word').map((w) => (
        <Card key={w._id}><Row style={{ justifyContent: 'space-between' }}><T>«{w.phrase}» = {MEANINGS.find((m) => m.k === w.meaning)?.l ?? w.meaning}</T><Btn small kind="ghost" title="حذف" onPress={() => remove(w._id)} /></Row></Card>
      ))}
      <Input placeholder="كلمة جديدة" value={phrase} onChangeText={setPhrase} />
      <Row style={{ marginBottom: 8 }}>{MEANINGS.map((m) => <Chip key={m.k} label={m.l} active={meaning === m.k} onPress={() => setMeaning(m.k)} />)}</Row>
      <ErrorText error={error} />
      <Btn title="أضف الكلمة" onPress={addWord} disabled={!phrase.trim()} />
    </Screen>
  );
}
