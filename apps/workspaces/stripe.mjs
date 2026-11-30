import Stripe from 'stripe';
import { stripeEventKey } from '../../packages/finance/contracts.ts';
import { assertCents } from '../../packages/finance/payment-policy.ts';
import { one, transaction, fail } from './db.mjs';

// Only invoicing reads are performed. Property and recipient associations come from an imported binding.
const events = new Set([
  'invoice.finalized',
  'invoice.updated',
  'invoice.paid',
  'invoice.payment_failed',
  'invoice.voided',
  'invoice.marked_uncollectible',
]);
export function invoiceWebhook(db, env, client) {
  const {
    STRIPE_READ_KEY: key,
    STRIPE_WEBHOOK_SECRET: secret,
    STRIPE_PLATFORM_ACCOUNT: account,
    STRIPE_MODE: mode,
  } = env;
  if (![key, secret, account, mode].some(Boolean)) return null;
  if (
    !db ||
    !['test', 'live'].includes(mode) ||
    (env.APP_ENV && (env.APP_ENV === 'production') !== (mode === 'live')) ||
    !key?.startsWith('rk_' + mode + '_') ||
    !secret?.startsWith('whsec_') ||
    !/^acct_[a-zA-Z0-9]+$/.test(account)
  )
    throw Error('Incomplete Stripe invoice configuration');
  const stripe = client ?? new Stripe(key, { maxNetworkRetries: 1, timeout: 6000 });
  return async function receive(body, signature) {
    let ev;
    try {
      ev = stripe.webhooks.constructEvent(body, signature, secret);
    } catch {
      fail(400, 'Invalid event signature.');
    }
    if (ev.livemode !== (mode === 'live') || (ev.account && ev.account !== account))
      fail(400, 'Incorrect Stripe account or mode.');
    if (!events.has(ev.type)) return;
    const id = ev.data?.object?.id;
    if (typeof id !== 'string' || !/^in_[a-zA-Z0-9]+$/.test(id))
      fail(400, 'Invalid invoice reference.');
    const eventKey = stripeEventKey({ mode, accountId: account }, ev.id);
    await transaction(db, async (tx) => {
      if (
        !(await one(
          tx,
          'INSERT INTO portal.stripe_events(event_key,invoice_ref) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_key',
          [eventKey, id],
        ))
      )
        return;
      const binding = await one(
        tx,
        'SELECT * FROM portal.stripe_invoice_bindings WHERE mode=$1 AND account_ref=$2 AND invoice_ref=$3 FOR UPDATE',
        [mode, account, id],
      );
      // An unmapped event can be retried after the authoritative mapping has been imported.
      if (!binding) fail(503, 'Invoice mapping is pending.');
      const invoice = await stripe.invoices.retrieve(id);
      if (
        invoice.id !== id ||
        invoice.livemode !== ev.livemode ||
        invoice.currency !== 'aud' ||
        invoice.customer !== binding.customer_ref
      )
        fail(409, 'Invoice does not match its authorised binding.');
      const state = { open: 'Issued', paid: 'Paid', void: 'Void', uncollectible: 'Uncollectible' }[
        invoice.status
      ];
      if (!state) return;
      const cents = assertCents(invoice.total),
        reference = invoice.number || id;
      await tx.query(
        `INSERT INTO portal.invoices(id,property_id,recipient,reference,amount_cents,state,issued_at)
        VALUES($1,$2,$3,$4,$5,$6,to_timestamp($7)) ON CONFLICT(id) DO UPDATE SET reference=excluded.reference,
        amount_cents=excluded.amount_cents,state=excluded.state,issued_at=excluded.issued_at`,
        [
          binding.local_id,
          binding.property_id,
          binding.recipient,
          reference,
          cents,
          state,
          invoice.status_transitions?.finalized_at ?? invoice.created,
        ],
      );
    });
  };
}
