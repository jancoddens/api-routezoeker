import type { Core } from '@strapi/strapi';

import { addNote, createFreeInvoice, deleteNote, getCrmPartner, listCrmPartners } from './crm-partners';
import {
  addSuppression,
  deleteMail,
  dryRun,
  duplicateMail,
  getMail,
  getResult,
  listMails,
  listSuppressions,
  preview,
  removeSuppression,
  saveMail,
  sendTest,
  startSend,
  stopSend,
} from './crm-mailer';
import { getProspect, getProspectBoard, updateProspects } from './crm-prospects';
import { getCrmSettings, saveCrmSettings } from './crm-settings';
import { getGpxCheckReport } from './gpx-check';
import { getOverview as getInvoicingOverview } from './partner-invoicing';
import { listTransactions } from './transactions';

// Menu CRM in de admin: overzicht en taken.
// Automatische taken komen uit de bestaande gegevens (abonnementen, proforma's,
// transacties, prospects, GPX-check, routemeldingen) en verdwijnen vanzelf als het
// werk gedaan is. Eigen taken en verborgen automatische taken staan in api::crm-task.

const TASK = 'api::crm-task.crm-task';
const PROSPECT = 'api::prospect.prospect';
const ISSUE = 'api::route-issue.route-issue';
// Transacties tot en met deze datum zijn al in Octopus geboekt (oud systeem).
const BOOKED_UNTIL = '2026-10-20';

export type TaskKind = 'proforma' | 'verlenging' | 'betaling' | 'factuur' | 'octopus' | 'prospect' | 'route' | 'eigen';

export type CrmTask = {
  key: string;
  kind: TaskKind;
  title: string;
  detail?: string;
  due: string | null;
  to?: string;
  action?: string;
  auto: boolean;
  id?: number;
};

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);
const euro = (value: number) => `€ ${value.toLocaleString('nl-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cm = (uid: string, documentId: string) => `/content-manager/collection-types/${uid}/${documentId}`;

const autoTasks = async (strapi: Core.Strapi): Promise<CrmTask[]> => {
  const tasks: CrmTask[] = [];
  const now = today();

  // Abonnementen en proforma's.
  const inv = await getInvoicingOverview(strapi);
  for (const s of inv.subscriptions as any[]) {
    if (s.due && !s.pendingInvoice) {
      tasks.push({
        key: `proforma:${s.documentId}:${day(s.nextRun)}`,
        kind: 'proforma',
        title: `Proforma maken voor ${s.name}`,
        detail: `${s.package || 'Abonnement'} · verlenging op ${day(s.nextRun)}`,
        due: day(s.nextRun),
        to: '/crm/facturen',
        action: 'Maak proforma',
        auto: true,
      });
    }
    if (s.reviewDue) {
      tasks.push({
        key: `verlenging:${s.documentId}:${s.endDate}`,
        kind: 'verlenging',
        title: `${s.name} contacteren over verlenging`,
        detail: `Geen automatische verlenging · loopt af op ${s.endDate}`,
        due: s.endDate,
        to: s.partnerDocumentId ? `/crm/partners/${s.partnerDocumentId}` : '/crm/partners',
        action: 'Open partner',
        auto: true,
      });
    }
  }
  const toBookInvoiceIds = new Set<number>();
  for (const i of inv.invoices as any[]) {
    if (i.overdue) {
      tasks.push({
        key: `betaling:${i.id}:${i.reminders}`,
        kind: 'betaling',
        title: `Betaling opvolgen: ${i.name}`,
        detail: `Proforma ${i.number} · ${euro(i.total)} · vervallen op ${day(i.dueDate)}${i.reminders ? ` · ${i.reminders} herinnering(en)` : ''}`,
        due: day(i.dueDate),
        to: '/crm/facturen',
        action: 'Herinner',
        auto: true,
      });
    }
    if (i.toBook) {
      toBookInvoiceIds.add(i.id);
      tasks.push({
        key: `factuur:${i.id}`,
        kind: 'factuur',
        title: `Factuur maken in Octopus voor ${i.name}`,
        detail: `Proforma ${i.number} betaald${i.paidAt ? ` op ${day(i.paidAt)}` : ''} · ${euro(i.total)}`,
        due: day(i.paidAt) || now,
        to: '/crm/facturen',
        action: 'Gegevens kopiëren',
        auto: true,
      });
    }
  }

  // Banktransacties zonder Octopus-nummer (betalingen van een proforma die nog geboekt
  // moet worden staan al hierboven).
  const tx = await listTransactions(strapi);
  for (const t of tx.items as any[]) {
    if (!t.toBook || !t.date || String(t.date) <= BOOKED_UNTIL) continue;
    if (t.invoiceId && toBookInvoiceIds.has(t.invoiceId)) continue;
    const out = t.direction === 'uit';
    tasks.push({
      key: `octopus:${t.id}`,
      kind: 'octopus',
      title: `Inboeken in Octopus: ${t.title}`,
      detail: `${out ? 'Aankoop (A1)' : 'Verkoop'} · ${out ? '−' : '+'} ${euro(Number(t.amount || 0))} op ${day(t.date)}`,
      due: day(t.date),
      to: '/crm/transacties',
      action: 'Octopus-nr. invullen',
      auto: true,
    });
  }

  // Prospects om op te volgen (binnen de week). In gesprek: apart; de rest gegroepeerd.
  const horizon = addDays(now, 7);
  const prospects = await strapi.db.query(PROSPECT).findMany({
    where: {
      follow_up_at: { $notNull: true, $lte: horizon },
      stage: { $in: ['gemaild', 'opgevolgd', 'in_gesprek'] },
      unsubscribed_at: { $null: true },
    },
    select: ['documentId', 'name', 'stage', 'follow_up_at', 'city'],
    orderBy: { follow_up_at: 'asc' },
    limit: 500,
  });
  const talking = prospects.filter((p: any) => p.stage === 'in_gesprek');
  for (const p of talking) {
    tasks.push({
      key: `prospect:${p.documentId}:${day(p.follow_up_at)}`,
      kind: 'prospect',
      title: `${p.name} opvolgen`,
      detail: `In gesprek${p.city ? ` · ${p.city}` : ''}`,
      due: day(p.follow_up_at),
      to: `/crm/prospects/${p.documentId}`,
      action: 'Open prospect',
      auto: true,
    });
  }
  const others = prospects.filter((p: any) => p.stage !== 'in_gesprek');
  if (others.length) {
    const first = day(others[0].follow_up_at);
    tasks.push({
      key: `prospects:${first}:${others.length}`,
      kind: 'prospect',
      title: `${others.length} prospect${others.length === 1 ? '' : 's'} opvolgen`,
      detail: 'Gemaild of opgevolgd, opvolgdatum bereikt of deze week',
      due: first,
      to: '/crm/prospects',
      action: 'Naar prospects',
      auto: true,
    });
  }

  // Routes: GPX-afwijkingen en nieuwe meldingen.
  const report: any = await getGpxCheckReport(strapi);
  const flagged = (report.results || []).filter((r: any) => r.status === 'afwijking' || r.status === 'fout');
  if (flagged.length) {
    tasks.push({
      key: `gpx:${report.finishedAt || report.startedAt}`,
      kind: 'route',
      title: `${flagged.length} route${flagged.length === 1 ? '' : 's'} nakijken in de GPX-check`,
      detail: 'GPX wijkt af van het knooppuntennetwerk',
      due: day(report.finishedAt) || now,
      to: '/crm/routes',
      action: 'Naar GPX-check',
      auto: true,
    });
  }
  const issues = await strapi.db.query(ISSUE).findMany({
    where: { issue_status: 'pending' },
    populate: { route: { select: ['title', 'documentId'] } },
    orderBy: { createdAt: 'asc' },
    limit: 50,
  });
  for (const i of issues as any[]) {
    tasks.push({
      key: `melding:${i.id}`,
      kind: 'route',
      title: `Melding nakijken: ${i.route?.title || 'route'}`,
      detail: `${i.category || 'melding'}${i.description ? ` · ${String(i.description).slice(0, 90)}` : ''}`,
      due: day(i.createdAt),
      to: cm(ISSUE, i.documentId),
      action: 'Open melding',
      auto: true,
    });
  }
  return tasks;
};

export const getTasks = async (strapi: Core.Strapi) => {
  const now = today();
  const stored = await strapi.db.query(TASK).findMany({ orderBy: [{ due_date: 'asc' }, { id: 'asc' }], limit: 1000 });
  const hidden = new Set(
    stored
      .filter((t: any) => t.auto_key && (t.done_at || (t.snoozed_until && String(t.snoozed_until) > now)))
      .map((t: any) => t.auto_key),
  );
  const auto = (await autoTasks(strapi)).filter((t) => !hidden.has(t.key));
  const own: CrmTask[] = stored
    .filter((t: any) => !t.auto_key && !t.done_at)
    .map((t: any) => ({
      key: `eigen:${t.id}`,
      id: t.id,
      kind: 'eigen' as const,
      title: t.title,
      detail: [t.link_label, t.notes].filter(Boolean).join(' · ') || undefined,
      due: day(t.due_date),
      to: t.link_type && t.link_id ? linkTo(t.link_type, t.link_id) : undefined,
      action: t.link_type ? 'Open' : undefined,
      auto: false,
    }));
  const done = stored
    .filter((t: any) => !t.auto_key && t.done_at)
    .sort((a: any, b: any) => String(b.done_at).localeCompare(String(a.done_at)))
    .slice(0, 30)
    .map((t: any) => ({ id: t.id, title: t.title, doneAt: t.done_at }));
  const tasks = [...auto, ...own].sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  return { today: now, tasks, done };
};

const linkTo = (type: string, id: string) => {
  switch (type) {
    case 'partner':
      return `/crm/partners/${id}`;
    case 'prospect':
      return `/crm/prospects/${id}`;
    case 'invoice':
      return '/crm/facturen';
    case 'transaction':
      return '/crm/transacties';
    case 'route':
      return cm('api::route.route', id);
    default:
      return undefined;
  }
};

const LINK_TYPES = ['partner', 'prospect', 'invoice', 'transaction', 'route'];

export const createTask = async (strapi: Core.Strapi, body: any) => {
  const title = String(body.title || '').trim();
  if (!title) throw new Error('Geef de taak een titel');
  const due = body.due ? String(body.due).slice(0, 10) : null;
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Ongeldige datum');
  const linkType = LINK_TYPES.includes(body.linkType) ? body.linkType : null;
  return strapi.db.query(TASK).create({
    data: {
      title: title.slice(0, 250),
      notes: body.notes ? String(body.notes).slice(0, 2000) : null,
      due_date: due,
      link_type: linkType,
      link_id: linkType && body.linkId ? String(body.linkId) : null,
      link_label: linkType && body.linkLabel ? String(body.linkLabel).slice(0, 200) : null,
    },
  });
};

export const updateTask = async (strapi: Core.Strapi, id: number, body: any) => {
  const data: any = {};
  if (body.title !== undefined) data.title = String(body.title).trim().slice(0, 250);
  if (body.due !== undefined) data.due_date = body.due ? String(body.due).slice(0, 10) : null;
  if (body.notes !== undefined) data.notes = body.notes ? String(body.notes).slice(0, 2000) : null;
  if (body.done !== undefined) data.done_at = body.done ? new Date().toISOString() : null;
  return strapi.db.query(TASK).update({ where: { id }, data });
};

export const deleteTask = (strapi: Core.Strapi, id: number) => strapi.db.query(TASK).delete({ where: { id, auto_key: { $null: true } } });

/** Automatische taak afvinken (done) of uitstellen (until = datum). */
export const dismissTask = async (strapi: Core.Strapi, body: any) => {
  const key = String(body.key || '');
  if (!key || key.startsWith('eigen:')) throw new Error('Onbekende taak');
  const until = body.until ? String(body.until).slice(0, 10) : null;
  const existing = await strapi.db.query(TASK).findOne({ where: { auto_key: key } });
  const data = {
    title: String(body.title || key).slice(0, 250),
    auto_key: key,
    done_at: until ? null : new Date().toISOString(),
    snoozed_until: until,
  };
  return existing ? strapi.db.query(TASK).update({ where: { id: existing.id }, data }) : strapi.db.query(TASK).create({ data });
};

export const getCrmOverview = async (strapi: Core.Strapi) => {
  const now = today();
  const [inv, { tasks }, report] = await Promise.all([getInvoicingOverview(strapi), getTasks(strapi), getGpxCheckReport(strapi)]);
  const subs = inv.subscriptions as any[];
  const active = subs.filter((s) => s.status === 'active' && s.package !== 'Free');
  const horizon = addDays(now, 30);
  const renewals = active.filter((s) => s.nextRun && day(s.nextRun)! <= horizon);
  const openInvoices = (inv.invoices as any[]).filter((i) => i.status === 'concept' || i.status === 'verstuurd');
  const overdue = openInvoices.filter((i) => i.overdue);
  const prospectsDue = await strapi.db.query(PROSPECT).count({
    where: { follow_up_at: { $notNull: true, $lte: now }, stage: { $in: ['gemaild', 'opgevolgd', 'in_gesprek'] } },
  });
  const flagged = ((report as any).results || []).filter((r: any) => r.status === 'afwijking' || r.status === 'fout').length;
  return {
    today: now,
    kpis: {
      partners: active.length,
      logies: active.filter((s) => !String(s.package || '').startsWith('Horeca')).length,
      horeca: active.filter((s) => String(s.package || '').startsWith('Horeca')).length,
      renewals: renewals.length,
      openInvoices: openInvoices.length,
      openAmount: openInvoices.reduce((sum, i) => sum + Number(i.total || 0), 0),
      overdue: overdue.length,
      prospectsDue,
      gpxFlagged: flagged,
      partnerIncome: inv.partnerIncome,
    },
    tasks: tasks.slice(0, 8),
    taskCount: tasks.length,
    lateCount: tasks.filter((t) => t.due && t.due <= now).length,
    renewals: active
      .filter((s) => s.nextRun)
      .slice(0, 10)
      .map((s) => ({
        documentId: s.documentId,
        partnerDocumentId: s.partnerDocumentId,
        name: s.name,
        package: s.package,
        nextRun: day(s.nextRun),
        price: s.price,
        noAutoRenewal: s.noAutoRenewal,
        pending: s.pendingInvoice,
      })),
  };
};

/** Tellers voor het CRM-submenu. */
export const getCounts = async (strapi: Core.Strapi) => {
  const { tasks } = await getTasks(strapi);
  const partners = await strapi.db.query('api::partner-subscription.partner-subscription').count({
    where: { publishedAt: { $notNull: true }, status_subscription: 'active', package: { $ne: 'Free' } },
  });
  return {
    tasks: tasks.length,
    toBook: tasks.filter((t) => t.kind === 'octopus' || t.kind === 'factuur').length,
    partners,
  };
};

export const registerCrmRoutes = (strapi: Core.Strapi) => {
  const config = { policies: ['admin::isAuthenticatedAdmin'] };
  const guard = (fn: (ctx: any) => Promise<unknown>) => async (ctx: any) => {
    try {
      ctx.body = await fn(ctx);
    } catch (error: any) {
      strapi.log.error(`CRM: ${error?.message}`);
      ctx.badRequest(error?.message || 'Er ging iets mis');
    }
  };
  strapi.server.routes({
    type: 'admin',
    prefix: '/crm',
    routes: [
      { method: 'GET', path: '/counts', handler: guard(() => getCounts(strapi)), config },
      { method: 'GET', path: '/overview', handler: guard(() => getCrmOverview(strapi)), config },
      { method: 'GET', path: '/tasks', handler: guard(() => getTasks(strapi)), config },
      { method: 'POST', path: '/tasks', handler: guard((ctx) => createTask(strapi, ctx.request.body || {})), config },
      { method: 'POST', path: '/tasks/dismiss', handler: guard((ctx) => dismissTask(strapi, ctx.request.body || {})), config },
      { method: 'PUT', path: '/tasks/:id', handler: guard((ctx) => updateTask(strapi, Number(ctx.params.id), ctx.request.body || {})), config },
      { method: 'DELETE', path: '/tasks/:id', handler: guard((ctx) => deleteTask(strapi, Number(ctx.params.id))), config },
      { method: 'GET', path: '/partners', handler: guard(() => listCrmPartners(strapi)), config },
      { method: 'GET', path: '/partners/:documentId', handler: guard((ctx) => getCrmPartner(strapi, String(ctx.params.documentId))), config },
      { method: 'POST', path: '/notes', handler: guard((ctx) => addNote(strapi, ctx.request.body || {}, ctx.state?.user)), config },
      { method: 'DELETE', path: '/notes/:id', handler: guard((ctx) => deleteNote(strapi, Number(ctx.params.id))), config },
      { method: 'POST', path: '/invoices/free', handler: guard((ctx) => createFreeInvoice(strapi, ctx.request.body || {})), config },
      { method: 'GET', path: '/prospects', handler: guard((ctx) => getProspectBoard(strapi, ctx.query || {})), config },
      { method: 'GET', path: '/prospects/:documentId', handler: guard((ctx) => getProspect(strapi, String(ctx.params.documentId))), config },
      { method: 'PUT', path: '/prospects', handler: guard((ctx) => updateProspects(strapi, ctx.request.body || {})), config },
      { method: 'GET', path: '/mails', handler: guard(() => listMails(strapi)), config },
      { method: 'POST', path: '/mails', handler: guard((ctx) => saveMail(strapi, null, ctx.request.body || {})), config },
      { method: 'GET', path: '/mails/:id', handler: guard((ctx) => getMail(strapi, Number(ctx.params.id))), config },
      { method: 'PUT', path: '/mails/:id', handler: guard((ctx) => saveMail(strapi, Number(ctx.params.id), ctx.request.body || {})), config },
      { method: 'DELETE', path: '/mails/:id', handler: guard((ctx) => deleteMail(strapi, Number(ctx.params.id))), config },
      { method: 'POST', path: '/mails/:id/duplicate', handler: guard((ctx) => duplicateMail(strapi, Number(ctx.params.id))), config },
      { method: 'GET', path: '/mails/:id/dry', handler: guard((ctx) => dryRun(strapi, Number(ctx.params.id))), config },
      { method: 'GET', path: '/mails/:id/preview', handler: guard((ctx) => preview(strapi, Number(ctx.params.id), Number(ctx.query?.index) || 0)), config },
      { method: 'POST', path: '/mails/:id/test', handler: guard((ctx) => sendTest(strapi, Number(ctx.params.id), ctx.state?.user?.email)), config },
      { method: 'POST', path: '/mails/:id/send', handler: guard((ctx) => startSend(strapi, Number(ctx.params.id), ctx.request.body || {})), config },
      { method: 'POST', path: '/mails/:id/stop', handler: guard((ctx) => stopSend(strapi, Number(ctx.params.id))), config },
      { method: 'GET', path: '/mails/:id/result', handler: guard((ctx) => getResult(strapi, Number(ctx.params.id))), config },
      { method: 'GET', path: '/suppressions', handler: guard(() => listSuppressions(strapi)), config },
      {
        method: 'POST',
        path: '/suppressions',
        handler: guard((ctx) => {
          const b = ctx.request.body || {};
          return addSuppression(strapi, { email: b.email, reason: 'handmatig', scope: ['prospects', 'partners', 'nieuwsbrief'].includes(b.scope) ? b.scope : 'alles', note: b.note });
        }),
        config,
      },
      { method: 'DELETE', path: '/suppressions/:id', handler: guard((ctx) => removeSuppression(strapi, Number(ctx.params.id))), config },
      {
        method: 'GET',
        path: '/lookup/routes',
        handler: guard(async (ctx) => {
          const q = String(ctx.query?.q || '').trim();
          if (q.length < 2) return [];
          const rows = await strapi.db.query('api::route.route').findMany({
            where: { publishedAt: { $notNull: true }, $or: [{ title: { $containsi: q } }, { slug: { $containsi: q } }] },
            select: ['documentId', 'title', 'slug'],
            populate: { theme: { select: ['title'] } },
            limit: 15,
          });
          return rows.map((r: any) => ({ documentId: r.documentId, title: r.title, theme: r.theme?.title || '' }));
        }),
        config,
      },
      { method: 'GET', path: '/settings', handler: guard(() => getCrmSettings(strapi)), config },
      { method: 'PUT', path: '/settings', handler: guard((ctx) => saveCrmSettings(strapi, ctx.request.body || {})), config },
    ],
  } as any);
};
