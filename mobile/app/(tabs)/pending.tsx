// Screen 9: entries without a price. They are not in any balance until completed.
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { getCached } from '@/api';
import { shortDate } from '@/format';
import type { Entry } from '@/types';
import { Btn, Card, Empty, Row, Screen, T } from '@/ui';

export default function Pending() {
  const [list, setList] = useState<Entry[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    try { setList((await getCached<Entry[]>('/api/entries/pending')).data); } catch {}
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen onRefresh={load} refreshing={refreshing}>
      <T muted size={13}>هذه القيود لا تدخل في حساب أي زبون حتى تكتب مبلغها.</T>
      {!list.length ? <Empty text="لا توجد قيود بلا سعر 👍" /> : null}
      {list.map((e) => (
        <Card key={e._id} tone="warn">
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold>{e.partyName}</T>
            <T muted size={12}>{shortDate(e.occurredAt)}</T>
          </Row>
          <T>{e.description || e.items.map((i) => i.text).join('، ')}</T>
          <Btn small title="بكم؟" onPress={() => router.push(`/price/${e._id}`)} />
        </Card>
      ))}
    </Screen>
  );
}
