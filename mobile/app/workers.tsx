// Screen 12: workers and permissions. Each entry keeps the name of who recorded it.
import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '@/api';
import type { Permissions, User } from '@/types';
import { Btn, C, Card, ErrorText, Input, Row, Screen, Section, T } from '@/ui';

const PERMS: { k: keyof Permissions; l: string }[] = [
  { k: 'addEntries', l: 'تسجيل الدين' },
  { k: 'editEntries', l: 'التعديل والإلغاء' },
  { k: 'seeTotals', l: 'رؤية مجموع ديون الدكان' },
  { k: 'manageCustomers', l: 'إضافة وتعديل الزبائن' },
];

export default function Workers() {
  const [users, setUsers] = useState<User[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { setUsers(await api.get<User[]>('/api/account/users')); }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function add() {
    setError(null);
    try {
      await api.post('/api/account/users', { name, permissions: { addEntries: true } });
      setName('');
      await load();
    } catch (e) { setError((e as Error).message); }
  }
  async function toggle(u: User, k: keyof Permissions, v: boolean) {
    await api.patch(`/api/account/users/${u._id}`, { permissions: { [k]: v } });
    await load();
  }
  async function setActive(u: User, v: boolean) {
    await api.patch(`/api/account/users/${u._id}`, { active: v });
    await load();
  }

  return (
    <Screen>
      {users.map((u) => (
        <Card key={u._id} style={{ opacity: u.active === false ? 0.5 : 1 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold>{u.name}</T>
            <T muted>{u.role === 'owner' ? 'المالك' : 'عامل'}</T>
          </Row>
          {u.role === 'worker' ? (
            <View style={{ marginTop: 8 }}>
              {PERMS.map((p) => (
                <Row key={p.k} style={{ justifyContent: 'space-between', marginVertical: 2 }}>
                  <T>{p.l}</T>
                  <Switch value={!!u.permissions?.[p.k]} onValueChange={(v) => toggle(u, p.k, v)} trackColor={{ true: C.green }} />
                </Row>
              ))}
              <Btn small kind="ghost" title={u.active === false ? 'تفعيل' : 'إيقاف هذا العامل'} onPress={() => setActive(u, u.active === false)} />
            </View>
          ) : null}
        </Card>
      ))}
      <Section title="عامل جديد" />
      <Input placeholder="اسم العامل" value={name} onChangeText={setName} />
      <T muted size={12}>يختار العامل رمزه في أول مرة يفتح فيها التطبيق من شاشة القفل.</T>
      <ErrorText error={error} />
      <Btn title="أضف" onPress={add} disabled={!name.trim()} />
    </Screen>
  );
}
