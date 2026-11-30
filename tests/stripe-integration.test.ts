import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAYMENT_TYPES, PROPOSED_RENT_FEE, validRentRoute, moneyMovementPermitted, knownPaymentType,
  modelRentalAllocation, modelSubscriptionAllocation, basisPointAmount } from '../packages/finance/payment-policy.ts';
import type { PaymentType } from '../packages/finance/payment-policy.ts';
import { tenantLedgerAmounts, stripeEventKey, stripeObjectKey, paymentOperationKey,
  reviewedPortalFeatures, PORTAL_FEATURE_POLICY } from '../packages/finance/contracts.ts';
import { RESIDENTIAL_PLAN } from '../packages/domain/residential-policy.ts';
import { RESIDENTIAL_SUPPORT_COMMERCIAL_APPROVED } from '../packages/marketing/pricing-publication.ts';

test('all payment categories remain movement-disabled, including unknown future flags', () => {
  for (const type of Object.keys(PAYMENT_TYPES) as PaymentType[])
    for (const action of ['charge','transfer','payout','refund','debit','create_subscription'] as const)
      assert.equal(moneyMovementPermitted(type, action), false);
  assert.equal(knownPaymentType('toString'), false);
  assert.equal(knownPaymentType('RENT_RESIDENTIAL'), true);
  assert.equal(PAYMENT_TYPES.BOND_SECURITY, 'statutory_external');
});
test('agency trust route and self-managed route remain distinct; candidate is not authorization', () => {
  assert.equal(validRentRoute('agency_managed','agency_trust_external'), true);
  assert.equal(validRentRoute('agency_managed','landlord_connect_candidate'), false);
  assert.equal(validRentRoute('self_managed','landlord_connect_candidate'), true);
  assert.equal(validRentRoute('self_managed','agency_trust_external'), false);
  assert.equal(validRentRoute('unknown','landlord_direct_external'), false);
});
test('rent allocation preserves full credit and exact cents', () => {
  const a = modelRentalAllocation(65_000,350);
  assert.equal(PROPOSED_RENT_FEE.approved,false);
  assert.equal(a.tenantCreditCents,65_000);
  assert.equal(a.grossFeeCents,1350);
  assert.equal(a.landlordAllocationCents,63650);
  assert.equal(a.feeAfterProviderCostCents,1000);
  assert.equal(a.landlordAllocationCents+a.providerCostCents+a.feeAfterProviderCostCents,a.tenantCreditCents);
  assert.equal(a.planningOnly,true);
});
test('provider cost deficit is explicit and does not alter tenant credit or owner allocation', () => {
  const a=modelRentalAllocation(65000,2000);
  assert.equal(a.fundingDeficitCents,650);
  assert.equal(a.landlordAllocationCents,63650);
  assert.equal(a.tenantCreditCents,65000);
});
test('round half-up; reject invalid cents or fee exceeding rent', () => {
  assert.equal(basisPointAmount(25,200),1);
  for(const amount of [-1,1.2,NaN,Infinity,100000001,0,1])
    assert.throws(()=>modelRentalAllocation(amount,0));
  assert.throws(()=>basisPointAmount(100,10001));
});
test('subscription tax reserve independent of fees and referral commission', () => {
  const a=modelSubscriptionAllocation(11000,1000,2000,300);
  assert.equal(a.gstReserveCents,1000);
  assert.equal(a.operatingResidualCents,7700);
  assert.equal(a.gstReserveCents+a.commissionCents+a.providerCostCents+a.operatingResidualCents,a.grossCents);
  assert.equal(modelSubscriptionAllocation(11000,1000,2000,400).gstReserveCents,1000);
  assert.throws(()=>modelSubscriptionAllocation(11000,12000,0,0));
});
test('partial payment and verified reversal; overpayment must be separately allocated', () => {
  assert.deepEqual(tenantLedgerAmounts(65000,40000,10000),{creditedCents:30000,outstandingCents:35000});
  assert.throws(()=>tenantLedgerAmounts(65000,70000,0));
  assert.throws(()=>tenantLedgerAmounts(65000,100,200));
});
test('provider identity and event deduplication scope includes mode and account', () => {
  const s={mode:'test',accountId:'acct_ABC'} as const;
  assert.equal(stripeEventKey(s,'evt_123'),'test:acct_ABC:evt_123');
  assert.notEqual(stripeEventKey(s,'evt_123'),stripeEventKey({...s,mode:'live'},'evt_123'));
  assert.notEqual(stripeEventKey(s,'evt_123'),stripeEventKey({...s,accountId:'acct_DEF'},'evt_123'));
  assert.throws(()=>stripeEventKey(s,'pi_123'));
  assert.throws(()=>stripeEventKey({...s,accountId:'../invalid'},'evt_123'));
  assert.equal(stripeObjectKey(s,'inpay_123'),'test:acct_ABC:inpay_123');
});
test('operation idempotency stable across retry and distinct for version and operation', () => {
  const s={mode:'test',accountId:'acct_ABC'} as const;
  const key=paymentOperationKey(s,'collect','obligation_1',1);
  assert.equal(key,paymentOperationKey(s,'collect','obligation_1',1));
  assert.notEqual(key,paymentOperationKey(s,'collect','obligation_1',2));
  assert.notEqual(key,paymentOperationKey(s,'refund','obligation_1',1));
  assert.throws(()=>paymentOperationKey(s,'collect','bad:id',1));
});
test('portal feature policy fails closed on extra, missing or enabled dangerous features', () => {
  assert.equal(reviewedPortalFeatures('tenant',PORTAL_FEATURE_POLICY.tenant),true);
  assert.equal(reviewedPortalFeatures('client',PORTAL_FEATURE_POLICY.client),true);
  assert.equal(reviewedPortalFeatures('tenant',PORTAL_FEATURE_POLICY.client),false);
  assert.equal(reviewedPortalFeatures('client',{...PORTAL_FEATURE_POLICY.client,subscription_cancel:true}),false);
  assert.equal(reviewedPortalFeatures('client',{...PORTAL_FEATURE_POLICY.client,new_capability:false}),false);
  assert.equal(reviewedPortalFeatures('tenant',{invoice_history:true}),false);
});
test('the existing residential proposal is unchanged and commercial approval remains false', () => {
  assert.equal(RESIDENTIAL_PLAN.weeklyExGstCents,5000);
  assert.equal(RESIDENTIAL_PLAN.weeklyIncGstCents,5500);
  assert.equal(RESIDENTIAL_PLAN.initialTermMonths,24);
  assert.equal(RESIDENTIAL_PLAN.cancellationNoticeDays,60);
  assert.equal(RESIDENTIAL_SUPPORT_COMMERCIAL_APPROVED,false);
});
