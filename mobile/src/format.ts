// Amounts are integers in OLD ouguiya (MRO), like on the server. 1 MRU = 10 MRO.
export type Currency = 'MRO' | 'MRU';

export function money(mro: number | null | undefined, currency: Currency = 'MRO'): string {
  if (mro === null || mro === undefined) return '—';
  if (currency === 'MRU') return `${(mro / 10).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} MRU`;
  return `${mro.toLocaleString('fr-FR')} أوقية`;
}

// What the merchant types, converted to MRO for the server.
export function toMro(typed: string, currency: Currency): number | null {
  const n = Number(String(typed).replace(/[^\d.]/g, ''));
  if (!n || n <= 0) return null;
  return currency === 'MRU' ? Math.round(n * 10) : Math.round(n);
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
