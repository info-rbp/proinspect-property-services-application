import { randomUUID } from 'node:crypto';
import { esc, newPage, helpPage } from '../tenant-portal/ui.mjs';
import { statuses } from '../tenant-portal/domain.mjs';
import { SERVICE_INTERESTS, FLOWS, summaryFor } from '../onboarding/public/workflows.mjs';

export { esc };
export const money = (cents) =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(
    Number(cents) / 100,
  );
export const date = (v) =>
  new Intl.DateTimeFormat('en-AU', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Australia/Perth',
  }).format(new Date(v));
const clean = (s) =>
  String(s)
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());
export const link = (url, title, primary = false) =>
  '<a class="' +
  (primary ? 'primary' : 'record-link') +
  '" href="' +
  esc(url) +
  '">' +
  esc(title) +
  '</a>';
const hidden = (name, value) =>
  '<input type="hidden" name="' + esc(name) + '" value="' + esc(value) + '">';
export const status = (v) => { const value=clean(v); const tone=/^(resolved|closed|completed|paid|approved|released|accepted|issued)$/i.test(value)?'done':/^(urgent|overdue|rejected|declined|failed|cancelled|action required)$/i.test(value)?'attention':/^(in progress|scheduled|processing|pending|under review)$/i.test(value)?'progress':''; return '<span class="status '+tone+'">'+esc(value)+'</span>'; };
export const textField = (name, label, { type = 'text', required = true, max = 150 } = {}) =>
  '<label class="field">' +
  esc(label) +
  (type === 'textarea' ? '<textarea rows="3"' : '<input type="' + esc(type) + '"') +
  ' name="' +
  name +
  '" maxlength="' +
  max +
  '"' +
  (required ? ' required' : '') +
  (type === 'textarea' ? '></textarea>' : '>') +
  '</label>';
export const select = (name, label, options, current = null) =>
  '<label class="field">' +
  esc(label) +
  '<select name="' +
  esc(name) +
  '" required>' +
  options
    .map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return (
        '<option value="' +
        esc(v) +
        '"' +
        (current === v ? ' selected' : '') +
        '>' +
        esc(l) +
        '</option>'
      );
    })
    .join('') +
  '</select></label>';
export const form = (
  user,
  url,
  content,
  label,
  { revision, fields = {}, multipart = false } = {},
) =>
  '<form action="' +
  esc(url) +
  '" method="post"' +
  (multipart ? ' enctype="multipart/form-data"' : '') +
  '>' +
  hidden('csrf', user.csrf) +
  hidden('nonce', randomUUID()) +
  (revision ? hidden('revision', revision) : '') +
  Object.entries(fields)
    .map(([k, v]) => hidden(k, v))
    .join('') +
  content +
  '<button class="primary" type="submit">' +
  esc(label) +
  '</button></form>';
export const panel = (title, body) =>
  '<section class="panel"><h2>' + esc(title) + '</h2>' + body + '</section>';
export const empty = (message) => '<p class="empty">' + esc(message) + '</p>';
export const feedback = (message,kind='notice') => '<p class="feedback '+(kind==='error'?'error':'')+'" role="'+(kind==='error'?'alert':'status')+'">'+esc(message)+'</p>';
export const dataTable=(caption,columns,items)=>items.length?'<div class="table-scroll" role="region" aria-label="'+esc(caption)+'" tabindex="0"><table><caption>'+esc(caption)+'</caption><thead><tr>'+columns.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+items.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty('No records available.');
const names = {
  tenant: 'Tenant Portal',
  client: 'Client Portal',
  admin: 'Admin Portal',
  onboarding: 'Onboarding',
  account: 'My account',
};
const nav = {
  client: [
    ['', 'Overview'],
    ['properties', 'Properties'],
    ['services', 'Services & inspections'],
    ['requests', 'Requests'],
    ['tenancies', 'Tenancies'],
    ['documents', 'Reports & documents'],
    ['approvals', 'Approvals & payments'],
  ],
  admin: [
    ['', 'Today'],
    ['requests', 'Ticket inbox'],
    ['properties', 'Property workspaces'],
    ['schedule', 'Schedule'],
    ['approvals', 'Approvals & work orders'],
    ['documents', 'Issued documents'],
    ['finance', 'Finance'],
  ],
  tenant: [
    ['', 'My Requests'],
    ['tenancies', 'My Tenancy'],
    ['documents', 'Documents'],
    ['help', 'Help Centre'],
  ],
  onboarding: [
    ['', 'Service categories'],
    ['applications', 'My applications'],
  ],
};
export function shell(ctx, title, body, { script, style, heading = true } = {}) {
  const { role = 'account', user, path = '/account', intake } = ctx;
  const links = [...(nav[role] ?? [])];
  if (role === 'admin' && (intake?.can_assess || intake?.can_approve))
    links.push(['applications', 'Onboarding assessments']);
  if(role==='admin' && ctx.accessAdmin) links.push(['access','Account access']);
  if(role==='admin' && ctx.accessAdmin && ctx.phase2) links.push(['operations','Operational configuration']);
  if(role==='admin' && ctx.phase2 && ctx.globalAuthority)links.push(['governance','Operational governance']);
  if(role==='admin' && ctx.phase2)links.push(['exceptions','Operational exceptions'],['audit','Operational audit']);
  if(role==='admin' && ctx.phase2 && (intake?.can_assess||intake?.can_approve||intake?.can_register)) links.push(['enquiries','Prospective enquiries']);
  const sidebar = links.length
    ? '<aside class="sidebar"><nav aria-label="' +
      esc(names[role]) +
      '">' +
      links
        .map(([key, label]) => {
          const href = '/' + role + (key ? '/' + key : '');
          return (
            '<a href="' +
            href +
            '"' +
            (href === path ? ' aria-current="page"' : key && path.startsWith(href+'/') ? ' aria-current="location"' : '') +
            '>' +
            esc(label) +
            '</a>'
          );
        })
        .join('') +
      '</nav></aside>'
    : '';
  const identity = user
    ? '<div class="identity">' +
      link('/account', user.label) +
      form(user, '/signout', '', 'Sign out') +
      '</div>'
    : link('/signin', 'Sign in');
  return (
    '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' +
    esc(title) +
    ' | ProInspect</title>' +
    (user ? '<meta name="workspace-csrf" content="' + esc(user.csrf) + '">' : '') +
    (style ? '<link rel="stylesheet" href="/workspace-assets/' + style + '">' : '') +
    '<link rel="stylesheet" href="/workspace-assets/admin.css"><link rel="stylesheet" href="/workspace-assets/workspace.css">' +
    (script ? '<script type="module" src="/workspace-assets/' + script + '"></script>' : '') +
    '</head><body><a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="/">ProInspect<small>PROPERTY SERVICES · ' +
    esc(names[role] ?? 'Workspaces') +
    '</small></a>' +
    identity +
    '</header><div class="' +
    (sidebar ? 'shell' : 'single') +
    '">' +
    sidebar +
    '<main id="main" tabindex="-1">' +
    (heading ? '<div class="page-head"><h1>' + esc(title) + '</h1></div>' : '') +
    body +
    '</main></div><footer>ProInspect Property Services · Western Australia</footer></body></html>'
  );
}
export function rowsView(items, emptyMessage, render) {
  return items.length
    ? '<ul class="record-list">' +
        items.map((x) => '<li class="record-row">' + render(x) + '</li>').join('') +
        '</ul>'
    : empty(emptyMessage);
}
export const ticketList = (role, records) =>
  rowsView(
    records,
    'No matching requests.',
    (r) =>
      '<div>' +
      link('/' + role + '/requests/' + r.id, r.subject) +
      '<small>' +
      esc(r.ref + ' · ' + r.property + ' · ' + r.category) +
      '</small></div>' +
      status(r.status),
  );
export function ticketFilters(role, path, url) {
  const opts = ['', ...statuses]
    .map(
      (s) =>
        '<option value="' +
        s +
        '"' +
        (s === url.searchParams.get('status') ? ' selected' : '') +
        '>' +
        (s || 'All statuses') +
        '</option>',
    )
    .join('');
  return (
    '<form class="filter-form" action="' +
    esc(path) +
    '" method="get"><label>Find a request<input name="q" type="search" maxlength="120" value="' +
    esc(url.searchParams.get('q') ?? '') +
    '"></label><label>Status<select name="status">' +
    opts +
    '</select></label><button class="secondary">Filter</button></form>'
  );
}
export function tenantPage(ctx, homes, newForm, url, error = '', values = {}) {
  const list = homes.map((h) => ({
    ...h,
    id: h.tenancy_id,
    property: h.label,
    membership_active: true,
  }));
  const render = (title, body) =>
    shell(
      ctx,
      title,
      (error ? '<p class="feedback error" role="alert">' + esc(error) + '</p>' : '') + body,
      { heading: false, script: newForm ? 'portal.js' : undefined },
    );
  return newForm
    ? newPage(
        ctx.user,
        list,
        values.category ?? url.searchParams.get('category'),
        error,
        values,
        render,
        '/tenant',
      )
    : helpPage(ctx.user, url, list, render, '/tenant');
}
export function clientForm(ctx, homes, service, url) {
  const permitted = homes.filter((p) => p.can_manage),
    home = permitted.find((p) => p.id === url.searchParams.get('property')) ?? permitted[0],
    name = service ? 'Request a service' : 'New request';
  if (!home) return shell(ctx, name, empty('No property is available for new instructions.'));
  const options = permitted.map((p) => [p.id, p.label]);
  const choose =
    service && permitted.length > 1
      ? '<form method="get">' +
        select('property', 'Property', options, home.id) +
        '<button class="secondary">Choose property</button></form>'
      : '';
  const fields = service
    ? hidden('property', home.id) +
      '<p>' +
      esc(home.label) +
      '</p>' +
      select('service', 'Service', Object.entries(SERVICE_INTERESTS[home.sector]))
    : select('property', 'Property', options, home.id);
  return shell(
    ctx,
    name,
    panel(
      'Instruction details',
      choose +
        form(
          ctx.user,
          '/client/' + (service ? 'services' : 'requests'),
          fields +
            textField('subject', 'Subject', { max: 120 }) +
            textField('description', 'Describe the work or assistance you need', {
              type: 'textarea',
              max: 2000,
            }),
          name,
        ),
    ),
  );
}
export const approvalList = (role, items) =>
  rowsView(
    items,
    'No quotations are available.',
    (a) =>
      '<div>' +
      link('/' + role + '/requests/' + a.request_id + '#approvals', a.description) +
      '<small>' +
      esc(a.property + ' · ' + a.ref + ' · ' + money(a.amount_cents)) +
      '</small></div>' +
      status(a.work_status ?? a.status),
  );
export const visitsList = (role, items) =>
  rowsView(
    items,
    'No upcoming appointments.',
    (v) =>
      '<div>' +
      link('/' + role + '/requests/' + v.request_id + '#appointments', v.title) +
      '<small>' +
      esc(v.property + ' · ' + date(v.starts) + ' Perth') +
      '</small></div>' +
      status((role === 'admin' || role === v.source ? v.response : null) ?? 'Confirmed'),
  );
export const docsList = (role, items) =>
  rowsView(
    items,
    'No documents have been issued to this workspace.',
    (d) =>
      '<div>' +
      link('/' + role + '/documents/' + d.id, d.title) +
      '<small>' +
      esc(d.property + ' · ' + date(d.issued_at)) +
      '</small></div>' +
      status('Issued'),
  );
export const invoicesList = (items) =>
  rowsView(
    items,
    'No issued invoices are available.',
    (i) =>
      '<div><strong>' +
      esc(i.reference) +
      '</strong><small>' +
      esc(i.property + ' · ' + money(i.amount_cents)) +
      '</small></div>' +
      status(i.state),
  );
export const propertyList = (role, homes) =>
  rowsView(
    homes,
    'No properties have been assigned.',
    (h) =>
      '<div>' +
      link('/' + role + '/properties/' + h.id, h.label) +
      '<small>' +
      esc(h.address) +
      '</small></div>' +
      status(h.sector),
  );
export const tenancyList = (items) =>
  rowsView(
    items,
    'No tenancy records are available.',
    (t) =>
      '<div><strong>' +
      esc(t.property) +
      '</strong><small>' +
      esc([t.agreement_type, t.starts, t.ends].filter(Boolean).join(' · ')) +
      '</small>' +
      (t.verified_at
        ? '<small>' +
          esc([t.contact_channel, t.after_hours].filter(Boolean).join(' · ')) +
          '</small>'
        : '') +
      '</div>' +
      status(t.tenancy_active ? 'Active' : 'Historical'),
  );
export const appsList = (base, items) =>
  rowsView(
    items,
    'No applications to show.',
    (a) =>
      '<div>' +
      link(base + '/' + a.id, FLOWS[a.sector].title) +
      '<small>' +
      esc(date(a.updated_at)) +
      '</small></div>' +
      status(a.status),
  );
export function onboardingHome(ctx, interest = '') {
  return shell(
    ctx,
    'Choose a service category',
    rowsView(
      Object.entries(FLOWS),
      '',
      ([sector, f]) =>
        '<div>' +
        link(
          '/onboarding/' +
            sector +
            (interest && sector === 'residential'
              ? '?service=' + encodeURIComponent(interest)
              : ''),
          f.title,
        ) +
        '<small>' +
        esc(f.description) +
        '</small></div>',
    ),
  );
}
export function applicationView(ctx, a, homes, assets, proposalPanel, hasOpenProposal) {
  const staff = ctx.role === 'admin',
    base = '/' + ctx.role + '/applications/' + a.id,
    f = (action, fields, label) =>
      form(ctx.user, base + '/' + action, fields, label, { revision: a.revision });
  const summary = summaryFor(a.sector, a.answers, true, assets)
    .map(
      (x) =>
        '<dt>' +
        esc(x.label.replace(/synthetic |sample /gi, '')) +
        '</dt><dd>' +
        esc(x.value) +
        '</dd>',
    )
    .join('');
  let body =
    '<p>' +
    status(a.status) +
    '</p>' +
    panel(
      'Application details',
      summary ? '<dl class="summary">' + summary + '</dl>' : empty('No requirements saved yet.'),
    );
  for (const q of a.questions)
    body += panel(
      'Information requested',
      '<p>' +
        esc(q.question) +
        '</p>' +
        (q.answer
          ? '<p>' + esc(q.answer) + '</p>'
          : !staff && a.status === 'information_required'
            ? f(
                'respond',
                hidden('question', q.id) +
                  textField('answer', 'Your response', { type: 'textarea', max: 2000 }),
                'Send response',
              )
            : ''),
    );
  if (!staff) {
    if (a.status === 'draft') body = link(base + '/edit', 'Continue application', true) + body;
    if (['draft', 'submitted', 'under_assessment', 'information_required'].includes(a.status))
      body +=
        '<details><summary>Withdraw application</summary>' +
        f('withdraw', '', 'Confirm withdrawal') +
        '</details>';
    if (a.status === 'activated') body += link('/client', 'Open Client Portal', true);
  } else {
    const g = ctx.intake;
    if (g.can_assess && a.status === 'submitted') body += f('claim', '', 'Start assessment');
    if (a.status === 'under_assessment' && g.can_assess && a.assignee_subject === ctx.user.id) {
      body += panel(
        'Assessment',
        f(
          'question',
          textField('question', 'Question for the applicant', { type: 'textarea', max: 2000 }),
          'Request information',
        ) +
          f(
            'review',
            '<label class="check"><input name="verified" value="yes" type="checkbox" required> I have checked identity, authority and supporting evidence.</label>' +
              textField('reason', 'Evidence references and assessment', {
                max: 2000,
                type: 'textarea',
              }),
            'Recommend approval',
          ) +
          '<details><summary>Decline application</summary>' +
          f('decline', textField('reason', 'Reason', { type: 'textarea', max: 2000 }), 'Decline') +
          '</details>',
      );
    }
    if (
      !hasOpenProposal &&
      g.can_approve &&
      a.assignee_subject !== ctx.user.id &&
      a.status === 'under_assessment' &&
      a.authority_verified &&
      a.evidence_verified
    ) {
      const free = a.sector === 'residential' && a.answers.intent === 'register',
        props = homes.filter((h) => h.can_manage && h.sector === a.sector);
      body += panel(
        'Independent decision',
        free && !props.length
          ? empty('An authorised property record is required to activate this registration.')
          : f(
              'complete',
              free
                ? [
                    a.answers.assetName || 'Primary property',
                    ...(a.answers.portfolioRecords ?? []).map((p) => p.name),
                  ]
                    .map((name) =>
                      select('property', 'Verified match for ' + name, [
                        ['', 'Choose the matching property'],
                        ...props.map((p) => [p.id, p.label + ' · ' + p.address]),
                      ]),
                    )
                    .join('')
                : '',
              free ? 'Activate property access' : 'Complete discovery',
            ),
      );
    }
  }
  return shell(ctx, FLOWS[a.sector].title + ' application', body + proposalPanel);
}
