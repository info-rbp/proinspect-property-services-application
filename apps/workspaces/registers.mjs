import { propertyTenancies } from './invitations.mjs';
import { noticePanel } from './admin-lifecycle.mjs';
import { propertyRelationships } from './admin-records.mjs';
import { knowledgePanel } from './admin-governance.mjs';
import { rows, one, missing } from './db.mjs';
import { tickets, propertiesFor, approvals } from './access.mjs';
import {
  shell,
  esc,
  link,
  form,
  panel,
  status,
  empty,
  rowsView,
  ticketList,
  ticketFilters,
  approvalList,
  visitsList,
  docsList,
  invoicesList,
  propertyList,
  tenancyList,
  tenantPage,
  clientForm,
  textField,
  select,
} from './views.mjs';

async function records(db, user, role, type, property = null) {
  const list = await tickets(db, user, role, { property }),
    ids = list.map((r) => r.id);
  if (type === 'visits')
    return rows(
      db,
      `SELECT a.*,p.label AS property,r.source FROM portal.appointments a JOIN portal.requests r ON r.id=a.request_id JOIN portal.properties p ON p.id=r.property_id
    WHERE a.request_id=ANY($1::uuid[]) AND a.active AND a.ends>now() ORDER BY a.starts`,
      [ids],
    );
  return rows(
    db,
    `SELECT d.id,d.title,d.issued_at,p.label AS property FROM portal.documents d JOIN portal.requests r ON r.id=d.request_id JOIN portal.properties p ON p.id=r.property_id
    WHERE d.request_id=ANY($1::uuid[]) AND ($2='admin' OR d.recipient=$3) ORDER BY d.issued_at DESC`,
    [ids, role, user.id],
  );
}
export async function issuedDocument(db, user, role, id) {
  const d = (await one(db, 'SELECT * FROM portal.documents WHERE id=$1', [id])) ?? missing();
  if (!(
    (role === 'admin' || d.recipient === user.id) &&
    (await tickets(db, user, role, { id: d.request_id })).length
  ))
    missing();
  return d;
}
async function invoices(db, user, role, property = null) {
  if (!['client', 'admin'].includes(role) || (role === 'admin' && !user.mfa)) return [];
  return rows(
    db,
    `SELECT i.*,p.label AS property FROM portal.invoices i JOIN portal.properties p ON p.id=i.property_id
    JOIN portal.property_access g ON g.property_id=p.id AND g.account_id=$1 AND g.role=$2
    WHERE g.can_finance AND ($2='admin' OR i.recipient=$1) AND ($3::uuid IS NULL OR p.id=$3) ORDER BY i.issued_at DESC`,
    [user.id, role, property],
  );
}
export async function registerPage(db, ctx, url, module, id) {
  const { role, user } = ctx,
    base = '/' + role,
    homes = await propertiesFor(db, user, role);
  const grants = homes.some((h) => h.can_manage),
    href = (path, title) => link(base + path, title, true);
  if (role === 'tenant' && ['help', 'new'].includes(module)) {
    const page=tenantPage(ctx,homes,module==='new',url);
    return ctx.phase2&&module==='help'?page.replace('</main>',await knowledgePanel(db)+'</main>'):page;
  }
  if (role === 'client' && module === 'new') return clientForm(ctx, homes, false, url);
  if (role === 'client' && module === 'new-service') return clientForm(ctx, homes, true, url);
  if (module === 'properties' && role !== 'tenant') {
    if (!id) {
      const create =
        role === 'admin' && ctx.intake?.can_register
          ? '<details class="panel"><summary>Register a verified property</summary>' +
            form(
              user,
              base + '/properties',
              textField('reference', 'Authoritative property reference') +
                textField('label', 'Property name') +
                textField('address', 'Property address', { max: 250 }) +
                select('sector', 'Property sector', [
                  'residential',
                  'commercial',
                  'co-living',
                  'co-working',
                  'construction',
                ]),
              'Register property',
            ) +
            '</details>'
          : '';
      return shell(
        ctx,
        'Properties',
        create + (ctx.phase2&&role==='admin'?link('/admin/customers','Customer and organisation register'):'') + panel('Property register', propertyList(role, homes)),
      );
    }
    const h = homes.find((x) => x.id === id) ?? missing(),
      [list, visits, docs, finance] = await Promise.all([
        tickets(db, user, role, { property: id }),
        records(db, user, role, 'visits', id),
        records(db, user, role, 'docs', id),
        invoices(db, user, role, id),
      ]);
    const tenancies =
      role === 'admin' && (h.can_invite || h.can_manage) ? await propertyTenancies(db, id) : [];
    const notice =
      role === 'admin' && h.can_manage && tenancies.length
        ? panel(
            'Property notice',
            form(
              user,
              base + '/properties/' + id + '/notice',
              select(
                'tenancy',
                'Tenancy',
                tenancies.map((t) => [t.id, t.label]),
              ) +
                textField('title', 'Notice title') +
                textField('body', 'Notice for these residents', { type: 'textarea', max: 2000 }),
              'Issue property update',
            ),
          )
        : '';
    return shell(
      ctx,
      h.label,
      '<p>' +
        esc(h.address) +
        '</p>' +
        (role === 'client' && h.can_manage
          ? href('/new-service?property=' + id, 'Request a service')
          : '') +
        notice + (ctx.phase2&&role==='admin'?await noticePanel(db,ctx,h)+await propertyRelationships(db,ctx,h):'') +
        panel('Requests and services', ticketList(role, list)) +
        panel('Appointments', visitsList(role, visits)) +
        panel('Issued documents', docsList(role, docs)) +
        (role === 'admin' && h.can_invite
          ? panel(
              'Property access',
              form(
                user,
                base + '/properties/' + id + '/tenancy',
                textField('label', 'Tenancy description'),
                'Add tenancy record',
              ) +
                form(
                  user,
                  base + '/properties/' + id + '/invite',
                  select('role', 'Workspace', ['client', 'tenant']) +
                    textField('email', 'Recipient email', { type: 'email', max: 254 }) +
                    select('tenancy', 'Tenancy for a tenant invitation', [
                      ['none', 'Client invitation'],
                      ...tenancies.map((t) => [t.id, t.label]),
                    ]),
                  'Create invitation',
                ),
            )
          : '') +
        (h.can_finance ? panel('Invoices', invoicesList(finance)) : '') +
        (role === 'admin' && h.can_manage
          ? panel(
              'Verified property contacts',
              form(
                user,
                base + '/properties/' + id + '/contacts',
                textField('channel', 'Management contact', { max: 300 }) +
                  textField('after_hours', 'After-hours instructions', { max: 300 }) +
                  textField('reference', 'Verification evidence reference'),
                'Save verified contacts',
              ),
            )
          : ''),
    );
  }
  if (module === 'tenancies' && role !== 'admin') {
    const ts =
      role === 'tenant'
        ? homes.map((h) => ({ ...h, property: h.label }))
        : await rows(
            db,
            `SELECT p.label AS property,t.label AS agreement_type,t.starts::text,t.ends::text,t.active AS tenancy_active FROM portal.tenancies t JOIN portal.properties p ON t.property_id=p.id
      JOIN portal.property_access g ON g.property_id=p.id AND g.account_id=$1 AND g.role='client' ORDER BY p.label,t.starts`,
            [user.id],
          );
    return shell(
      ctx,
      role === 'tenant' ? 'My Tenancy' : 'Tenancies',
      panel('Tenancy records', tenancyList(ts)) +
        (role === 'tenant'
          ? panel(
              'Property notices',
              rowsView(
                await rows(
                  db,
                  `SELECT n.title,${ctx.phase2?"CASE WHEN w.notice_id IS NULL THEN n.body ELSE 'This notice has been withdrawn.' END AS body":"n.body"},p.label FROM portal.notices n JOIN portal.tenancy_members m ON m.tenancy_id=n.tenancy_id AND m.account_id=$1 AND m.active
        JOIN portal.tenancies t ON t.id=n.tenancy_id JOIN portal.properties p ON p.id=t.property_id ${ctx.phase2?'LEFT JOIN foundation.notice_withdrawals w ON w.notice_id=n.id':''} WHERE (t.starts IS NULL OR n.issued_at::date>=t.starts) AND (t.ends IS NULL OR n.issued_at::date<=t.ends) AND (t.starts IS NULL OR t.starts<=CURRENT_DATE) ORDER BY n.issued_at DESC`,
                  [user.id],
                ),
                'No property notices have been issued.',
                (n) =>
                  '<div><strong>' +
                  esc(n.title) +
                  '</strong><small>' +
                  esc(n.label) +
                  '</small><p class="preserve">' +
                  esc(n.body) +
                  '</p></div>',
              ),
            )
          : '') +
        (role === 'tenant'
          ? panel('Appointments', visitsList(role, await records(db, user, role, 'visits')))
          : ''),
    );
  }
  if (module === 'documents')
    return shell(
      ctx,
      role === 'client' ? 'Reports & documents' : 'Issued documents',
      docsList(role, await records(db, user, role, 'docs')),
    );
  if (module === 'schedule' && role === 'admin')
    return shell(ctx, 'Schedule', visitsList(role, await records(db, user, role, 'visits')));
  if (module === 'finance' && role === 'admin')
    return shell(
      ctx,
      'Finance',
      panel('Issued invoices', invoicesList(await invoices(db, user, role))),
    );
  if (module === 'approvals' && role !== 'tenant')
    return shell(
      ctx,
      role === 'admin' ? 'Approvals & work orders' : 'Approvals & payments',
      panel('Quotations and decisions', approvalList(role, await approvals(db, user, role))) +
        (role === 'client' ? panel('Invoices', invoicesList(await invoices(db, user, role))) : ''),
    );
  if (
    module === 'requests' ||
    (module === 'services' && role === 'client') ||
    (module === '' && role === 'tenant')
  ) {
    const service = module === 'services',
      name = service
        ? 'Services & inspections'
        : role === 'tenant'
          ? 'My Requests'
          : role === 'admin'
            ? 'Ticket inbox'
            : 'Requests';
    const requested = Number(url.searchParams.get('page')),
      page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, 100000)) : 1;
    const pageLink = (number, label) => {
      const params = new URLSearchParams(url.searchParams);
      params.set('page', String(number));
      return link(ctx.path + '?' + params, label);
    };
    const items = await tickets(db, user, role, {
      search: (url.searchParams.get('q') ?? '').trim().slice(0, 120),
      status: url.searchParams.get('status') ?? '',
      kind: service ? 'service' : '',
      limit: 26,
      offset: (page - 1) * 25,
    });
    return shell(
      ctx,
      name,
      '<div class="workspace-tools">' +
        (role === 'tenant' && homes.some((h) => h.tenancy_active)
          ? href('/new', 'New request')
          : role === 'client' && grants
            ? href(service ? '/new-service' : '/new', service ? 'Request a service' : 'New request')
            : '') +
        '</div>' +
        panel(
          'Register',
          ticketFilters(role, ctx.path, url) +
            ticketList(role, items.slice(0, 25)) +
            (page > 1 || items.length > 25
              ? '<nav class="actions" aria-label="Register pages">' +
                (page > 1 ? pageLink(page - 1, 'Previous page') : '') +
                (items.length > 25 ? pageLink(page + 1, 'Next page') : '') +
                '</nav>'
              : ''),
        ) +
        (service
          ? panel(
              'Upcoming appointments',
              visitsList(role, await records(db, user, role, 'visits')),
            )
          : ''),
    );
  }
  if (module === '') {
    const [list, visits, decisions] = await Promise.all([
      tickets(db, user, role),
      records(db, user, role, 'visits'),
      approvals(db, user, role),
    ]);
    const metrics = [
      ['Properties', homes.length, 'properties'],
      [
        'Open requests',
        list.filter((r) => !['Resolved', 'Closed'].includes(r.status)).length,
        'requests',
      ],
      ['Pending decisions', decisions.filter((a) => a.status === 'Pending').length, 'approvals'],
    ];
    return shell(
      ctx,
      role === 'admin' ? 'Today' : 'Portfolio overview',
      '<div class="metrics">' +
        metrics
          .map(
            ([title, value, key]) =>
              '<a class="metric" href="' +
              base +
              '/' +
              key +
              '"><strong>' +
              value +
              '</strong><span>' +
              title +
              '</span></a>',
          )
          .join('') +
        '</div>' +
        panel(
          'Requests needing attention',
          ticketList(
            role,
            list
              .filter((r) =>
                role === 'admin'
                  ? r.status === 'Received' || (r.priority === 'Urgent' && r.status !== 'Closed')
                  : r.status === 'Action required',
              )
              .slice(0, 8),
          ),
        ) +
        panel(
          'Decisions awaiting review',
          approvalList(role, decisions.filter((a) => a.status === 'Pending').slice(0, 8)),
        ) +
        panel('Upcoming appointments', visitsList(role, visits.slice(0, 8))),
    );
  }
  missing();
}
