/**
 * Portable finance planning rules. No IO, Stripe secrets, authorization or
 * commercial activation. Import only from an independently authorized service.
 * Payment movement is explicitly disabled in this repository.
 */
export const PAYMENT_POLICY_VERSION = 'proinspect-finance-2026-11-draft' as const;
export const MAX_CENTS = 100_000_000;
export const PAYMENT_TYPES = {
  RENT_RESIDENTIAL: 'rent',
  RENT_COMMERCIAL: 'rent',
  RENT_COSPACE: 'rent',
  BOND_SECURITY: 'statutory_external',
  BOND_PET: 'statutory_external',
  UTILITY_WATER: 'third_party_candidate',
  UTILITY_OTHER: 'third_party_candidate',
  TENANCY_COMPENSATION: 'third_party_candidate',
  COMMERCIAL_OUTGOINGS: 'third_party_candidate',
  SERVICE_INSPECTION: 'first_party_candidate',
  SERVICE_MAINTENANCE: 'first_party_candidate',
  SERVICE_OTHER: 'first_party_candidate',
  SUBSCRIPTION: 'first_party_candidate',
  MEMBERSHIP_COWORKING: 'first_party_candidate',
  AGENCY_INVOICE: 'first_party_candidate',
  CONTRACTOR_PAYMENT: 'disbursement_candidate',
  REFERRAL_COMMISSION: 'disbursement_candidate',
  OTHER_INVOICE: 'unclassified',
} as const;
export type PaymentType = keyof typeof PAYMENT_TYPES;
export type ManagerMode = 'agency_managed' | 'self_managed';
export type RentRoute = 'agency_trust_external' | 'landlord_direct_external' | 'landlord_connect_candidate';
export type MoneyAction = 'charge' | 'transfer' | 'payout' | 'refund' | 'debit' | 'create_subscription';

export function validRentRoute(mode: unknown, route: unknown): boolean {
  return (mode === 'agency_managed' && route === 'agency_trust_external') ||
    (mode === 'self_managed' && (route === 'landlord_direct_external' || route === 'landlord_connect_candidate'));
}
/** Deliberate hard stop: do not turn a planning record, verified account or flag into movement. */
export function moneyMovementPermitted(_type: PaymentType, _action: MoneyAction): false {
  return false;
}
export function knownPaymentType(value: unknown): value is PaymentType {
  return typeof value === 'string' && Object.hasOwn(PAYMENT_TYPES, value);
}
export function assertCents(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CENTS) throw new RangeError('Invalid '+label);
  return value;
}
export function assertPositiveCents(value: number, label = 'amount'): number {
  if (assertCents(value, label) === 0) throw new RangeError('Zero '+label);
  return value;
}
export function basisPointAmount(cents: number, basisPoints: number): number {
  assertCents(cents);
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000)
    throw new RangeError('Invalid basis points');
  // Half-up rounding in integer cents; no binary floating-point currency.
  return Number((BigInt(cents) * BigInt(basisPoints) + 5000n) / 10000n);
}
export const PROPOSED_RENT_FEE = Object.freeze({ basisPoints: 200, fixedCents: 50, payer: 'landlord', approved: false } as const);
export function modelRentalAllocation(grossRentCents: number, actualProviderCostCents: number) {
  assertPositiveCents(grossRentCents, 'rent');
  assertCents(actualProviderCostCents, 'provider cost');
  const grossFeeCents = basisPointAmount(grossRentCents, PROPOSED_RENT_FEE.basisPoints) + PROPOSED_RENT_FEE.fixedCents;
  if (grossFeeCents > grossRentCents) throw new RangeError('Fee exceeds rent');
  return {
    currency: 'AUD', tenantCreditCents: grossRentCents, grossFeeCents,
    landlordAllocationCents: grossRentCents - grossFeeCents,
    providerCostCents: actualProviderCostCents,
    feeAfterProviderCostCents: grossFeeCents - actualProviderCostCents,
    // A deficit is visible, never collected from the tenant or silently deducted from the landlord.
    fundingDeficitCents: Math.max(0, actualProviderCostCents - grossFeeCents),
    taxTreatment: 'unapproved', planningOnly: true,
  } as const;
}
/** GST supplied by a verified taxable invoice, not calculated on net Stripe settlement. */
export function modelSubscriptionAllocation(grossCents: number, invoiceGstCents: number,
  commissionCents: number, actualProviderCostCents: number) {
  assertPositiveCents(grossCents);
  for (const n of [invoiceGstCents, commissionCents, actualProviderCostCents]) assertCents(n);
  if (invoiceGstCents > grossCents || commissionCents > grossCents)
    throw new RangeError('Allocation exceeds invoice consideration');
  const operatingResidualCents = grossCents - invoiceGstCents - commissionCents - actualProviderCostCents;
  return { currency: 'AUD', grossCents, gstReserveCents: invoiceGstCents, commissionCents,
    providerCostCents: actualProviderCostCents, operatingResidualCents,
    fundingDeficitCents: Math.max(0, -operatingResidualCents), planningOnly: true } as const;
}
