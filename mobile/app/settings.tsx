// Screen 15: security and trust. Lock, backup, entries waiting for the internet, and options.
import { useCallback, useState } from 'react';
import { Switch } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth';
import { counts, flush } from '@/outbox';
import type { Merchant } from '@/types';
import { Btn, C, Card, Row, Screen, Section, T } from '@/ui';

const OPTIONS: { k: keyof Merchant['settings']; l: string; sub: string }[] = [
  { k: 'notifyCustomerAfterEntry', l: 'رسالة للزبون بعد كل قيد', sub: 'على واتساب، لمن وافق فقط' },
  { k: 'readConfirmationAloud', l: 'قراءة التأكيد بصوت عالٍ', sub: '«محمد، 450، صحيح؟»' },
  { k: 'unusualAmountWarning', l: 'تنبيه إذا كان المبلغ غريباً', sub: 'مثل 5000 بدل 500' },
];

export default function Settings() {
  const { merchant, refresh, user, setUnlocked } = useAuth();
  const [box, setBox] = useState({ entries: 0, audio: 0, ready: 0 });
  useFocusEffect(useCallback(() => { void counts().then(setBox); }, []));
  const isOwner = user?.role === 'owner';

  async function toggle(k: keyof Merchant['settings'], v: boolean) {
    await api.patch('/api/account/merchant', { settings: { [k]: v } });
    await refresh();
  }

  return (
    <Screen>
      <Section title="القفل" />
      <Card>
        <T bold>قفل ببصمة الوجه أو الرمز</T>
        <T muted size={13}>يُقفل التطبيق كلما خرجت منه. لكل بائع رمزه.</T>
        <Btn small kind="secondary" title="قفل الآن" onPress={() => setUnlocked(false)} />
      </Card>

      <Section title="النسخ الاحتياطي" />
      <Card tone={box.entries + box.audio ? 'warn' : 'ok'}>
        <T bold>{box.entries + box.audio ? `تنتظر الإنترنت: ${box.entries} قيود، ${box.audio} تسجيلات` : 'كل شيء محفوظ على السحابة'}</T>
        <T muted size={13}>دفترك محفوظ على الخادم. إذا ضاع هاتفك، سجّل الدخول برقمك من هاتف جديد فيرجع كاملاً.</T>
        <Btn small kind="secondary" title="أرسل الآن" onPress={() => { void flush().then(() => counts().then(setBox)); }} />
      </Card>

      <Section title="الثقة" />
      {OPTIONS.map((o) => (
        <Card key={o.k}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row style={{ flex: 1 }}><T bold>{o.l}</T></Row>
            <Switch disabled={!isOwner} value={!!merchant?.settings[o.k]} onValueChange={(v) => toggle(o.k, v)} trackColor={{ true: C.green }} />
          </Row>
          <T muted size={12}>{o.sub}</T>
        </Card>
      ))}
      {isOwner ? <Btn title="سجل التعديلات" kind="ghost" onPress={() => router.push('/audit')} /> : null}
    </Screen>
  );
}
