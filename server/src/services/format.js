// Amounts are stored in old ouguiya (MRO). Display follows the merchant's choice.
function formatAmount(mro, currency = 'MRO') {
  if (mro === null || mro === undefined) return '—';
  if (currency === 'MRU') {
    const v = mro / 10;
    return `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} أوقية جديدة`;
  }
  return `${mro.toLocaleString('fr-FR')} أوقية`;
}
module.exports = { formatAmount };
