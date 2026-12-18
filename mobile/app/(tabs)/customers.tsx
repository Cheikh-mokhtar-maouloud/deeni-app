// Screen 6: customers, with the filters "due soon", "late" and "over the limit".
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { getCached } from '@/api';
import { useAuth } from '@/auth';
import { money } from '@/format';
import type { Customer } from '@/types';
import { Btn, C, Card, Chip, Empty, Input, Row, Screen, T } from '@/ui';

const FILTERS = [
  { key: '', label: 'الكل' },
  { key: 'soon', label: 'موعدهم قريب' },
  { key: 'late', label: 'متأخرون' },
  { key: 'over_limit', label: 'تجاوزوا السقف' },
];

export default function Customers() {
  const { merchant, can } = useAuth();
  const cur = merchant?.currencyDisplay ?? 'MRO';
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState(params.filter ?? '');
  const [search, setSearch] = useState('');
  const [list, setList] = useState<Customer[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const q = new URLSearchParams();
    if (filter) q.set('filter', filter);
    if (search) q.set('search', search);
    try {
      setList((await getCached<Customer[]>(`/api/customers?${q.toString()}`)).data);
    } catch {}
    setRefreshing(false);
  }, [filter, search]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen onRefresh={load} refreshing={refreshing}>
      <Input placeholder="ابحث بالاسم أو اللقب أو الهاتف" value={search} onChangeText={setSearch} onSubmitEditing={load} returnKeyType="search" />
      <Row style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        {FILTERS.map((f) => <Chip key={f.key} label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} />)}
      </Row>
      {can('manageCustomers') ? <Btn title="+ زبون جديد" kind="secondary" onPress={() => router.push('/customer/new')} /> : null}
      {!list.length ? <Empty text="لا يوجد زبائن هنا" /> : null}
      {list.map((c) => (
        <Card key={c._id} onPress={() => router.push(`/customer/${c._id}`)} tone={c.due === 'late' || c.overLimit ? 'danger' : c.due === 'soon' ? 'warn' : undefined}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T bold>{c.name}{c.nicknames.length ? ` (${c.nicknames.join('، ')})` : ''}</T>
              <T muted size={12}>
                {c.dueDay ? `موعد الدفع: يوم ${c.dueDay}` : 'بلا موعد'}
                {c.due === 'late' ? ' · متأخر' : c.due === 'soon' ? ' · قريب' : ''}
                {c.overLimit ? ' · تجاوز السقف' : ''}
              </T>
            </View>
            {c.balance !== undefined ? <T bold color={c.balance > 0 ? C.text : C.green}>{money(c.balance, cur)}</T> : null}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
