import {accessAdmin,accessPage,changeAccess,redeemStaff} from './account-access.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PortalError } from '../tenant-portal/domain.mjs';
import { createQuarantineStorage } from '../tenant-portal/integrations.mjs';
import { FLOWS, getFlow, SERVICE_INTERESTS } from '../onboarding/public/workflows.mjs';
import { connect, one, fail, missing, uuid, digest, same, transaction, once } from './db.mjs';
import {
  actorFor,
  identityProvider,
  readIdentity,
  cookie,
  cookieValue,
  destination,
} from './identity.mjs';
import { rolesFor, propertiesFor, ticket, intakeRole } from './access.mjs';
import { createRequest, changeRequest, detail, attach } from './operations.mjs';
import {
  applications,
  application,
  startApplication,
  saveApplication,
  assess,
  assetsFor,
} from './onboarding.mjs';
import {
  shell,
  link,
  panel,
  esc,
  form,
  textField,
  rowsView,
  appsList,
  onboardingHome,
  applicationView,
  tenantPage,
} from './views.mjs';
import { registerPage, issuedDocument } from './registers.mjs';
import { invoiceWebhook } from './stripe.mjs';
import { manageProperty, registerProperty, invitationCode, redeem } from './invitations.mjs';
import { proposalDetails, proposalView } from './proposals.mjs';
import { requestView } from './request-view.mjs';
import { adminToday, adminInbox, adminConfiguration, changeAdminOperations, ticketOperationsPanel, changeTicketOperations, routeNewRequest, recordStaffResponse, checkEditor } from './admin-operations.mjs';

import { changeNotice } from './admin-lifecycle.mjs';
import { enquiriesPage, changeEnquiry, customersPage } from './admin-records.mjs';

import { settingsPage, changeSettings, exceptionPage, changeException, auditPage, auditCsv } from './admin-governance.mjs';
import { globalAuthority } from './account-access.mjs';

const routes =
  /^\/(?:account|signin|signout|auth|onboarding|client|tenant|admin|workspace-assets)(?:\/|$)/;
export const isWorkspacePath = (path) => routes.test(path) || path === '/api/stripe/webhook';
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const html = (s, code = 200) =>
  new Response(s, {
    status: code,
    headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
  });
const json = (result, code = 200) => Response.json(result, { status: code, headers });
const redirect = (path, cookies = []) => {
  const h = new Headers({ ...headers, Location: path });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers: h });
};
const assets = {
  'admin.css': '../admin/public/admin.css',
  'workspace.css': './workspace.css',
  'portal.js': '../tenant-portal/portal.js',
  'onboarding.css': '../onboarding/public/onboarding.css',
  'workflows.mjs': '../onboarding/public/workflows.mjs',
  'wizard.mjs': '../onboarding/public/wizard.mjs',
  'client.mjs': '../onboarding/public/client.mjs',
};
const roleNames = { tenant: 'Tenant Portal', client: 'Client Portal', admin: 'Admin Portal' };
async function payload(request, upload, api) {
  const type = request.headers.get('content-type') ?? '',
    limit = upload ? 10 * 1024 * 1024 + 65536 : api ? 512 * 1024 : 64 * 1024;
  if (
    upload
      ? !/^multipart\/form-data;\s*boundary=/i.test(type)
      : api
        ? !/^application\/json(?:;|$)/i.test(type)
        : !/^application\/x-www-form-urlencoded(?:;|$)/i.test(type)
  )
    fail(415, 'Unsupported form format.');
  if (Number(request.headers.get('content-length') ?? 0) > limit)
    fail(413, 'Submission is too large.');
  const chunks = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.length;
    if (size > limit) fail(413, 'Submission is too large.');
    chunks.push(part);
  }
  const bytes = Buffer.concat(chunks);
  let data;
  try {
    data = api
      ? JSON.parse(bytes.toString())
      : await new Response(bytes, { headers: { 'Content-Type': type } }).formData();
  } catch {
    fail(400, 'The form could not be read.');
  }
  if (api && (!data || typeof data !== 'object' || Array.isArray(data)))
    fail(400, 'Expected a JSON object.');
  // Multipart boundaries change across retries. Hash the submitted fields and file bytes instead.
  const fingerprint = api
    ? JSON.stringify(data)
    : JSON.stringify(
        await Promise.all(
          [...data]
            .filter(([k]) => k !== 'csrf')
            .map(async ([k, v]) => [
              k,
              typeof v === 'string'
                ? v
                : [
                    v.name,
                    createHash('sha256')
                      .update(Buffer.from(await v.arrayBuffer()))
                      .digest('hex'),
                  ],
            ]),
        ),
      );
  return {
    data,
    key: api ? request.headers.get('Idempotency-Key') : data.get('nonce'),
    fingerprint,
  };
}
async function applicantResponse(db, u, id) {
  const { sector, status, revision, answers, questions } = await application(db, u, id);
  return json({ id, sector, status, revision, answers, questions });
}
function appError(ctx, err, api) {
  const code = err instanceof PortalError ? err.status : 503,
    message =
      err instanceof PortalError
        ? err.message
        : 'The workspace is temporarily unavailable. Please try again.';
  if (!(err instanceof PortalError))
    console.error(
      JSON.stringify({
        event: 'workspace_unavailable',
        code: /^[A-Z0-9_]{1,30}$/.test(err?.code ?? '') ? err.code : 'DEPENDENCY',
      }),
    );
  if (api)
    return json(
      { error: { code: code === 409 ? 'STALE_REVISION' : 'WORKSPACE_ERROR', message } },
      code,
    );
  return html(
    shell(
      ctx,
      code === 404 ? 'Record unavailable' : 'Request could not be completed',
      '<p role="alert">' +
        esc(message) +
        '</p>' +
        link(ctx.user ? '/account' : '/signin', ctx.user ? 'Return to my account' : 'Sign in') +
        ' · ' +
        link('/contact', 'Contact ProInspect'),
    ),
    code,
  );
}
export function createWorkspaceHandler(env, origin, dependencies = {}) {
  // A private dependency with incomplete settings must not take the public website offline.
  const configured = (name, read) => {
    try {
      return read();
    } catch {
      console.error(
        JSON.stringify({ event: 'workspace_configuration_unavailable', component: name }),
      );
      return null;
    }
  };
  const settings = configured('identity', () => readIdentity(env));
  const db =
    dependencies.db ?? (settings ? configured('database', () => connect(settings.database)) : null);
  const provider =
    dependencies.provider ?? (settings && db ? identityProvider(settings, origin) : null);
  const storage =
    dependencies.storage ??
    (env.EVIDENCE_BUCKET && env.SCANNER_ORIGIN
      ? configured('evidence', () => createQuarantineStorage({ bucket: env.EVIDENCE_BUCKET }))
      : null);
  const webhook = env.APP_ENV==='local' && dependencies.developmentWebhook ? dependencies.developmentWebhook : configured('invoice_reader', () => invoiceWebhook(db, env, dependencies.stripe));
  async function handle(request) {
    const url = new URL(request.url),
      path = url.pathname.replace(/\/$/, '') || '/',
      parts = path.split('/').slice(1);
    const [root, module = '', id, action, sub] = parts,
      api = root === 'onboarding' && module === 'api',
      read = ['GET', 'HEAD'].includes(request.method);
    const ctx = {
      role: Object.hasOwn(roleNames, root) || root === 'onboarding' ? root : 'account',
      path,
      user: null,
      phase2: env.APP_ENV === 'local',
    };
    let tenantValues;
    try {
      if (url.origin !== origin) fail(400, 'Invalid application origin.');
      if (path === '/api/stripe/webhook') {
        if (request.method !== 'POST') fail(405, 'POST is required.');
        if (!webhook) fail(503, 'Invoice integration is awaiting configuration.');
        const chunks = [];
        let size = 0;
        for await (const part of request.body ?? []) {
          size += part.length;
          if (size > 512 * 1024) fail(413, 'Event is too large.');
          chunks.push(part);
        }
        await webhook(Buffer.concat(chunks), request.headers.get('stripe-signature'));
        return new Response(null, { status: 204, headers });
      }
      if (!read && !['POST', ...(api ? ['PATCH'] : [])].includes(request.method))
        fail(405, 'Method unavailable.');
      if (
        !read &&
        (request.headers.get('origin') !== origin ||
          request.headers.get('sec-fetch-site') === 'cross-site')
      )
        fail(403, 'Reload the form on the ProInspect website.');
      if (root === 'workspace-assets') {
        if (!read || parts.length !== 2 || !Object.hasOwn(assets, module)) missing();
        return new Response(await readFile(new URL(assets[module], import.meta.url)), {
          headers: {
            ...headers,
            'Content-Type': module.endsWith('.css') ? 'text/css' : 'text/javascript',
          },
        });
      }
      if (root === 'auth') {
        if (request.method !== 'GET') fail(405, 'Use GET for sign-in.');
        if (parts.length !== 2 || !['start', 'callback'].includes(module)) missing();
        if (!provider) fail(503, 'Account sign-in is awaiting configuration.');
        if (module === 'start') {
          const login = await provider.start(db, url.searchParams.get('returnTo'));
          return redirect(login.location, [login.cookie]);
        }
        const result = await provider.finish(db, request, url);
        return redirect(result.location, result.cookies);
      }
      if (db) ctx.user = await actorFor(db, request, origin);
      const u = ctx.user;
      if (root === 'signin' && read && parts.length === 1) {
        const returnTo = destination(url.searchParams.get('returnTo'));
        if (u) return redirect(returnTo);
        return html(
          shell(
            ctx,
            'Sign in to ProInspect',
            panel(
              'Your account',
              provider
                ? '<p>Continue with your ProInspect identity to access your assigned workspaces.</p>' +
                    link(
                      '/auth/start?returnTo=' + encodeURIComponent(returnTo),
                      'Continue to sign in',
                      true,
                    )
                : '<p>Online account sign-in is awaiting configuration. Contact ProInspect for assistance.</p>' +
                    link('/contact', 'Contact ProInspect', true),
            ),
          ),
          provider ? 200 : 503,
        );
      }
      if (root === 'onboarding' && read && parts.length === 1) {
        const sector = url.searchParams.get('sector'),
          interest = url.searchParams.get('service');
        if (
          (sector !== null && !getFlow(sector)) ||
          (interest !== null &&
            (!getFlow(sector) || !Object.hasOwn(SERVICE_INTERESTS[sector], interest)))
        )
          fail(400, 'Unknown onboarding category or service.');
        if (sector)
          return redirect(
            '/onboarding/' + sector + (interest ? '?service=' + encodeURIComponent(interest) : ''),
          );
        return html(onboardingHome(ctx));
      }
      if (!u && root === 'onboarding' && getFlow(module) && read && parts.length === 2) {
        return html(
          shell(
            ctx,
            FLOWS[module].title + ' onboarding',
            panel(
              'Start an application',
              '<p>' +
                esc(FLOWS[module].description) +
                '</p>' +
                link(
                  '/signin?returnTo=' + encodeURIComponent(destination(path + url.search)),
                  'Sign in to start',
                  true,
                ),
            ),
          ),
        );
      }
      if (!u) {
        if (!read || api) fail(401, 'Sign in to continue.');
        return redirect('/signin?returnTo=' + encodeURIComponent(destination(path)));
      }
      const roles = await rolesFor(db, u);
      if (Object.hasOwn(roleNames, root) && !roles.includes(root)) missing();
      if (root === 'admin') {ctx.intake = await intakeRole(db, u);ctx.accessAdmin=await accessAdmin(db,u);ctx.globalAuthority=ctx.phase2&&await globalAuthority(db,u);}
      const base = '/' + root;
      if (read) {
        if (api) {
          if (parts.length === 3 && id === 'assets')
            return json({ assets: await assetsFor(db, u) });
          if (parts.length === 3 && id === 'session')
            return json({ actor: { id: u.id, label: u.label, email: u.verified_email } });
          if (parts.length === 4 && id === 'applications' && uuid(action))
            return await applicantResponse(db, u, action);
          missing();
        }
        if (root === 'admin' && module==='access' && parts.length===2) return html(await accessPage(db,ctx));
        if (ctx.phase2 && root === 'admin') {
          if (parts.length === 1) return html(await adminToday(db,ctx));
          if (parts.length === 2 && module === 'requests') return html(await adminInbox(db,ctx,url));
          if (parts.length === 2 && module === 'operations') return html(await adminConfiguration(db,ctx));
          if (parts.length===2&&module==='governance') return html(await settingsPage(db,ctx));
          if (parts.length===2&&module==='exceptions') return html(await exceptionPage(db,ctx,url));
          if (parts.length===2&&module==='audit') return html(await auditPage(db,ctx,url));
          if (parts.length===3&&module==='audit'&&id==='export')return new Response(await auditCsv(db,u,url),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="operational-audit.csv"'}});
          if (module==='enquiries' && (parts.length===2||(parts.length===3&&uuid(id)))) return html(await enquiriesPage(db,ctx,url,id));
          if (module==='customers' && (parts.length===2||(parts.length===3&&uuid(id)))) return html(await customersPage(db,ctx,url,id));
        }
        if (root === 'account' && parts.length === 1)
          return html(
            shell(
              ctx,
              'My account',
              panel(
                'Your workspaces',
                rowsView([...roles, 'onboarding'], '', (r) =>
                  link('/' + r, roleNames[r] ?? 'Start or resume onboarding'),
                ),
              ) + link('/onboarding/invitation', 'Redeem an invitation'),
            ),
          );
        if (root === 'onboarding' && module === 'invitation' && parts.length === 2)
          return html(
            shell(
              ctx,
              'Redeem an invitation',
              panel(
                'Invitation details',
                form(
                  u,
                  path,
                  textField('code', 'Invitation code', { max: 43 }),
                  'Accept invitation',
                ),
              ),
            ),
          );
        if (['onboarding', 'admin'].includes(root) && module === 'applications') {
          const staff = root === 'admin';
          if (!id)
            return html(
              shell(
                ctx,
                staff ? 'Onboarding assessments' : 'My applications',
                appsList(base + '/applications', await applications(db, u, staff)),
              ),
            );
          const a = await application(db, u, id, { staff });
          if (!staff && action === 'edit' && parts.length === 4 && a.status === 'draft') {
            const interest = url.searchParams.get('service') ?? '';
            return html(
              shell(
                ctx,
                FLOWS[a.sector].title + ' application',
                '<div id="wizard" data-workspace="true" data-mode="edit" data-application="' +
                  a.id +
                  '" data-sector="' +
                  a.sector +
                  '" data-interest="' +
                  esc(Object.hasOwn(SERVICE_INTERESTS[a.sector], interest) ? interest : '') +
                  '"></div><noscript>Enable JavaScript to edit the application.</noscript>',
                { style: 'onboarding.css', script: 'wizard.mjs' },
              ),
            );
          }
          if (action) missing();
          const proposal = await proposalDetails(db, a, staff);
          return html(
            applicationView(
              ctx,
              a,
              staff ? await propertiesFor(db, u, 'admin') : [],
              await assetsFor(db, u),
              proposalView(ctx, a, base + '/applications/' + id, proposal),
              ['draft', 'issued', 'accepted'].includes(proposal.proposal?.status),
            ),
          );
        }
        if (root === 'onboarding' && getFlow(module) && parts.length === 2) {
          const interest = url.searchParams.get('service') ?? '';
          return html(
            shell(
              ctx,
              FLOWS[module].title + ' onboarding',
              panel(
                'Start an application',
                form(
                  u,
                  '/onboarding/applications',
                  '<p>' + esc(FLOWS[module].description) + '</p>',
                  'Create draft',
                  {
                    fields: {
                      sector: module,
                      service: Object.hasOwn(SERVICE_INTERESTS[module], interest) ? interest : '',
                    },
                  },
                ),
              ) + link('/onboarding/applications', 'My applications'),
            ),
          );
        }
        if (!Object.hasOwn(roleNames, root)) missing();
        if (module === 'requests' && uuid(id)) {
          const r = await ticket(db, u, root, id);
          if (action === 'files' && uuid(sub) && parts.length === 5) {
            const file =
              (await one(
                db,
                "SELECT * FROM portal.attachments WHERE id=$1 AND request_id=$2 AND state='released' AND ($3='admin' OR audience=$3)",
                [sub, id, root],
              )) ?? missing();
            if (!storage) fail(503, 'Evidence storage is unavailable.');
            return new Response(await storage.read(file.object_ref), {
              headers: {
                ...headers,
                'Content-Type': 'application/octet-stream',
                'Content-Disposition':
                  "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
              },
            });
          }
          if (action) missing();
          return html(requestView(ctx, r, await detail(db, u, root, r), Boolean(storage), ctx.phase2 && root === 'admin' ? await ticketOperationsPanel(db,ctx,r) : ''));
        }
        if (module === 'documents' && uuid(id) && parts.length === 3) {
          const d = await issuedDocument(db, u, root, id);
          return new Response(d.body, {
            headers: {
              ...headers,
              'Content-Type': 'text/plain; charset=utf-8',
              'Content-Disposition': 'attachment; filename="proinspect-document.txt"',
            },
          });
        }
        if (id && !(module === 'properties' && uuid(id) && parts.length === 3)) missing();
        return html(await registerPage(db, ctx, url, module, id));
      }
      const upload =
        module === 'requests' && action === 'attachments' && Object.hasOwn(roleNames, root);
      const { data, key, fingerprint } = await payload(request, upload, api);
      if (!same(api ? request.headers.get('X-CSRF-Token') : data.get('csrf'), u.csrf))
        fail(403, 'Reload the form before submitting.');
      if (root === 'tenant' && module === 'requests' && !id)
        tenantValues = Object.fromEntries(
          [...data.entries()].filter(([key, val]) => key !== 'csrf' && typeof val === 'string'),
        );
      if (root === 'signout' && parts.length === 1) {
        await transaction(db,async tx=>{
          await tx.query('DELETE FROM portal.sessions WHERE token_hash=$1',[digest(cookieValue(request,origin,'workspace'))]);
          await tx.query("INSERT INTO portal.audit(actor,event,record_id) VALUES($1,'signed_out',$1)",[u.id]);
        });
        return redirect('/signin', [cookie(origin, 'workspace', '', 0)]);
      }
      const result = await transaction(db, async (tx) => {
        const current=await one(tx,'SELECT a.id FROM portal.accounts a JOIN portal.sessions s ON s.account_id=a.id WHERE a.id=$1 AND a.enabled AND s.token_hash=$2 AND s.expires>now() FOR SHARE OF a,s',[u.id,digest(cookieValue(request,origin,'workspace'))]);
        if(!current) fail(401,'Sign in to continue.');
        await tx.query("SELECT set_config('proinspect.actor',$1,true)",[u.id]);
        return once(tx, u.id, key, request.method + ' ' + path + ' ' + fingerprint, async () => {
          if (api) {
            if (id === 'applications' && uuid(action) && parts.length === 6) {
              const step = parts[5];
              if (
                (sub === 'steps' && request.method === 'PATCH' && step !== 'submit') ||
                (sub === 'commands' && request.method === 'POST' && step === 'submit')
              )
                return saveApplication(tx, u, action, step, data);
            }
            missing();
          }
          if(root==='admin' && module==='access' && parts.length===3) return changeAccess(tx,u,id,data,{phase2:ctx.phase2});
          if(ctx.phase2 && root==='admin' && module==='operations' && parts.length===3) return changeAdminOperations(tx,u,id,data);
          if(ctx.phase2 && root==='admin' && module==='governance' && parts.length===3)return changeSettings(tx,u,id,data);
          if(ctx.phase2 && root==='admin' && module==='exceptions' && parts.length===3&&uuid(id))return changeException(tx,u,id,data);
          if(ctx.phase2 && root==='admin' && module==='enquiries' && (parts.length===3&&id==='new'||parts.length===4&&uuid(id))) return changeEnquiry(tx,u,id,action??id,data);
          if(ctx.phase2 && root==='admin' && module==='properties' && uuid(id) && action==='notice-change' && parts.length===4) return changeNotice(tx,u,id,data);
          if(ctx.phase2 && root==='admin' && module==='requests' && uuid(id) && parts.length===4 && action.startsWith('ops-')) return changeTicketOperations(tx,u,id,action.slice(4),data);
          if(root==='onboarding' && module==='invitation' && parts.length===2) return await redeemStaff(tx,u,data.get('code'),{phase2:ctx.phase2}) ? '/admin' : redeem(tx,u,data);
          if (root === 'onboarding' && module === 'applications' && !id) {
            const a = await startApplication(tx, u, data.get('sector')),
              service = data.get('service');
            return (
              base +
              '/applications/' +
              a.id +
              '/edit' +
              (service && Object.hasOwn(SERVICE_INTERESTS[data.get('sector')], service)
                ? '?service=' + encodeURIComponent(service)
                : '')
            );
          }
          if (
            ['onboarding', 'admin'].includes(root) &&
            module === 'applications' &&
            uuid(id) &&
            parts.length === 4
          ) {
            await assess(tx, u, id, action, data, root === 'admin');
            return base + '/applications/' + id;
          }
          if (!Object.hasOwn(roleNames, root)) missing();
          if (['requests', 'services'].includes(module) && parts.length === 2) {
            if (module === 'services' && root !== 'client') missing();
            const created = await createRequest(tx,u,root,data,module === 'services' ? 'service' : 'request');
            if(ctx.phase2) await routeNewRequest(tx,u,created);
            return base + '/requests/' + created;
          }
          if (module === 'requests' && uuid(id) && parts.length === 4) {
            if(ctx.phase2&&root==='admin'){
              await ticket(tx,u,root,id,true);
              await checkEditor(tx,u,id);
            }
            if (upload) await attach(tx, u, root, id, data, storage);
            else {
              await changeRequest(tx, u, root, id, action, data,{phase2:ctx.phase2});
              if(ctx.phase2 && root==='admin' && action==='reply') await recordStaffResponse(tx,u,id,data.get('audience'));
            }
            return base + '/requests/' + id;
          }
          if (root === 'admin' && module === 'properties' && parts.length === 2)
            return registerProperty(tx, u, data);
          if (root === 'admin' && module === 'properties' && uuid(id) && parts.length === 4)
            return manageProperty(tx, u, id, action, data);
          missing();
        });
      });
      if (result?.invitation)
        return html(
          shell(
            ctx,
            'Invitation created',
            panel(
              'Single-use invitation',
              '<p>Share this code privately with the intended recipient. It expires in 48 hours. They can enter it after signing in at My account.</p><p><code>' +
                invitationCode(u.csrf, result.invitation) +
                '</code></p>',
            ) + link(module==='access'?'/admin/access':'/admin/properties/'+id,'Return to administration'),
          ),
        );
      return api ? await applicantResponse(db, u, result.applicationId) : redirect(result);
    } catch (err) {
      if (tenantValues && err instanceof PortalError && err.status === 400) {
        const homes = await propertiesFor(db, ctx.user, 'tenant');
        return html(tenantPage(ctx, homes, true, url, err.message, tenantValues), 400);
      }
      return appError(ctx, err, api);
    }
  }
  return { handle, close: () => db?.end() };
}
