/** Transport-neutral contracts. Not a substitute for server-side access control. */
import type { PaymentType } from './payment-policy.ts';
import { assertCents, assertPositiveCents } from './payment-policy.ts';

export const FINANCE_CONTRACT_VERSION = 'v1' as const;
export type StripeMode = 'test' | 'live';
export type ProviderScope = Readonly<{ mode: StripeMode; accountId: string }>;
export type PaymentState = 'scheduled' | 'processing' | 'confirmed' | 'failed' | 'cancelled' | 'review';
export type SettlementState = 'not_applicable' | 'pending' | 'available' | 'transferred' | 'paid_out' | 'failed' | 'review';
export type RiskState = 'clear' | 'refund_pending' | 'partially_refunded' | 'refunded' | 'disputed' | 'hold';
export type PortalAudience = 'client' | 'tenant' | 'admin';
export type FinanceScope = Readonly<{ audience: PortalAudience; scopeId: string }>;
export interface FinanceTransaction {
  id: string; type: PaymentType; currency: 'AUD'; grossCents: number;
  paymentState: PaymentState; settlementState: SettlementState; riskState: RiskState;
  refundedCents: number; updatedAt: string;
}
export interface TenantPaymentView extends FinanceTransaction {
  obligationId: string; appliedCents: number; outstandingCents: number;
}
export interface ClientSettlementView extends FinanceTransaction {
  propertyId: string; landlordAllocationCents: number; landlordFeeCents: number;
}
export interface AdminPaymentView extends FinanceTransaction {
  scopeId: string; providerScope: ProviderScope | null;
  actualProviderCostCents: number | null; reconciliation: 'unmatched' | 'matched' | 'exception';
}
/** Read-only projection of verified ledger facts. Never use a payout or browser redirect to credit rent. */
export function tenantLedgerAmounts(dueCents: number, verifiedAppliedCents: number, verifiedReversedCents: number) {
  assertPositiveCents(dueCents, 'obligation');
  assertCents(verifiedAppliedCents, 'applied');
  assertCents(verifiedReversedCents, 'reversed');
  if (verifiedReversedCents > verifiedAppliedCents || verifiedAppliedCents > dueCents)
    throw new RangeError('Invalid obligation allocation; allocate excess separately');
  const creditedCents = verifiedAppliedCents - verifiedReversedCents;
  return { creditedCents, outstandingCents: dueCents - creditedCents };
}
export function providerScopeKey(scope: ProviderScope): string {
  if (!['test', 'live'].includes(scope.mode) || !/^acct_[A-Za-z0-9]+$/.test(scope.accountId) || scope.accountId.length > 128)
    throw new Error('Invalid provider scope');
  return scope.mode + ':' + scope.accountId;
}
/** Derive only after SDK signature verification and endpoint/account/mode validation. */
export function stripeEventKey(scope: ProviderScope, eventId: string): string {
  if (!/^evt_[A-Za-z0-9]+$/.test(eventId) || eventId.length > 128) throw new Error('Invalid event identity');
  return providerScopeKey(scope) + ':' + eventId;
}
export function stripeObjectKey(scope: ProviderScope, objectId: string): string {
  if (!/^(pi|ch|in|inpay|sub|cus|cs|seti|mandate|tr|po|re|dp|txn|pm|acct|price|prod|bpc)_[A-Za-z0-9_]+$/.test(objectId)
      || objectId.length > 128) throw new Error('Invalid provider object identity');
  return providerScopeKey(scope) + ':' + objectId;
}
/** Model a durable, versioned business operation; persist prior to any provider request. */
export function paymentOperationKey(scope: ProviderScope, operation: 'checkout' | 'mandate' | 'collect' | 'refund' | 'transfer',
  internalId: string, version: number): string {
  if (!['checkout','mandate','collect','refund','transfer'].includes(operation) ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(internalId) || !Number.isSafeInteger(version) || version < 1)
    throw new Error('Invalid operation identity');
  return 'pi-v1:' + providerScopeKey(scope) + ':' + operation + ':' + internalId + ':' + version;
}
/** Normalized portal feature policy; the backend must fetch and verify the real Stripe configuration.
 * A tenant rent mandate is managed through the approved tenancy flow, not an unrestricted Billing Portal.
 */
export const PORTAL_FEATURE_POLICY = {
  tenant: { invoice_history: true, payment_method_update: false, customer_update: false, subscription_update: false,
    subscription_cancel: false, subscription_pause: false },
  client: { invoice_history: true, payment_method_update: true, customer_update: false, subscription_update: false,
    subscription_cancel: false, subscription_pause: false },
} as const;
export function reviewedPortalFeatures(audience: 'tenant' | 'client', normalized: unknown): boolean {
  if (!Object.hasOwn(PORTAL_FEATURE_POLICY, audience) || !normalized || typeof normalized !== 'object' || Array.isArray(normalized)) return false;
  const expected = PORTAL_FEATURE_POLICY[audience];
  const actual = normalized as Record<string, unknown>;
  return Object.keys(expected).every(k => Object.hasOwn(actual,k) && actual[k] === expected[k as keyof typeof expected]) &&
    Object.keys(actual).every(k => Object.hasOwn(expected, k));
}
