import { router, type Href } from 'expo-router';
import { useAuth } from '@/auth';
import { Btn, Card, Screen, Section, T } from '@/ui';

type Item = { title: string; sub: string; href: Href; owner?: boolean };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'الحسابات', items: [
    { title: 'حساب العائلة', sub: 'الأب يدفع عن الكل', href: '/families' },
    { title: 'الديون الميؤوس منها', sub: 'منفصلة عن المجموع ولا تُحذف', href: '/bad-debts' },
    { title: 'دفتر المورّدين', sub: 'ما لك وما عليك', href: '/suppliers', owner: true },
    { title: 'الدفع من الهاتف', sub: 'بنكيلي، مصرفي، سداد', href: '/payments' },
    { title: 'نقل الدفتر القديم', sub: 'صوّر الصفحة وأكّد كل مبلغ', href: '/notebook' },
  ] },
  { title: 'الزبائن', items: [
    { title: 'موافقة الزبائن على واتساب', sub: 'وافق، لم يرد، رفض', href: '/consent' },
    { title: 'بلاغات الزبائن', sub: '«هناك خطأ؟»', href: '/disputes' },
    { title: 'القاموس', sub: 'العملة، الألقاب، كلماتك', href: '/dictionary' },
  ] },
  { title: 'الأمان والثقة', items: [
    { title: 'العمال والصلاحيات', sub: 'من يسجّل ومن يعدّل', href: '/workers', owner: true },
    { title: 'سجل التعديلات', sub: 'لا يمكن حذفه', href: '/audit', owner: true },
    { title: 'الإعدادات', sub: 'القفل، النسخ الاحتياطي، الرسائل', href: '/settings' },
  ] },
];

export default function More() {
  const { user, signOut, setUnlocked } = useAuth();
  const isOwner = user?.role === 'owner';
  return (
    <Screen>
      {GROUPS.map((g) => (
        <Section key={g.title} title={g.title} />
      )).flatMap((sec, gi) => [sec, ...GROUPS[gi].items.filter((i) => !i.owner || isOwner).map((i) => (
        <Card key={i.title} onPress={() => router.push(i.href)}>
          <T bold>{i.title}</T>
          <T muted size={13}>{i.sub}</T>
        </Card>
      ))])}
      <Btn title="قفل التطبيق / تغيير البائع" kind="secondary" onPress={() => setUnlocked(false)} />
      <Btn title="تسجيل الخروج" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
