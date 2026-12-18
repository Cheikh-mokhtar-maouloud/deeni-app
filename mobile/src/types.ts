import type { Currency } from './format';

export type Permissions = { addEntries: boolean; editEntries: boolean; seeTotals: boolean; manageCustomers: boolean };
export type User = { _id: string; name: string; role: 'owner' | 'worker'; permissions: Permissions; faceEnabled?: boolean; active?: boolean };
export type Merchant = {
  _id: string; phone: string; shopName: string; currencyDisplay: Currency;
  settings: { notifyCustomerAfterEntry: boolean; readConfirmationAloud: boolean; unusualAmountWarning: boolean; monthlyStatementAuto: boolean; badDebtSuggestAfterDays: number };
};
export type Customer = {
  _id: string; name: string; nicknames: string[]; phone?: string; balance?: number; creditLimit: number; dueDay?: number;
  status: 'active' | 'bad_debt'; familyId?: string; portalToken: string; due?: 'soon' | 'late' | null; overLimit?: boolean;
  whatsappConsent?: { status: 'not_asked' | 'pending' | 'accepted' | 'refused'; updatedAt?: string };
  lastPaymentAt?: string;
};
export type Item = { text: string; amount: number | null };
export type Entry = {
  _id: string; partyId: string; partyType: 'customer' | 'supplier'; type: 'debt' | 'payment'; description: string; items: Item[];
  amount: number | null; balanceAfter: number | null; status: 'confirmed' | 'pending_price' | 'voided';
  source: string; audioUrl?: string; createdBy?: { _id: string; name: string } | string; occurredAt: string; partyName?: string;
};
export type Proposal = {
  customerSaid: string; customerId: string | null; type: 'debt' | 'payment'; items: Item[]; amount: number | null; needsPrice: boolean; totalMismatch: boolean;
};
export type VoiceResult = { transcript: string; audioUrl?: string; entries: Proposal[]; unknownNames: string[] };
export type Warning = { code: 'unusual_amount' | 'over_limit' | 'bad_debt_customer' | 'payment_exceeds_balance'; usual?: number; limit?: number; balance?: number };
