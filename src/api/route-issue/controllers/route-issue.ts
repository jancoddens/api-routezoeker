/**
 * route-issue controller
 *
 * Meldingen komen binnen als "pending" en zijn pas zichtbaar op de site nadat
 * iemand ze in Strapi (Content Manager > Routeprobleem) op "open" zet.
 * Opgeloste meldingen blijven nog RESOLVED_VISIBLE_DAYS zichtbaar.
 */

import { factories } from '@strapi/strapi';

const UID = 'api::route-issue.route-issue';
const CONTENT_LOCALE = process.env.STRAPI_LOCALE || 'nl';
const RESOLVED_VISIBLE_DAYS = 60;
const MIN_TEXT_LENGTH = 10;
const MAX_TEXT_LENGTH = 1000;

const CATEGORIES = [
  'afgesloten',
  'onbegaanbaar',
  'bewegwijzering',
  'werken',
  'gevaarlijk',
  'routefout',
  'andere',
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  afgesloten: 'Pad of weg afgesloten',
  onbegaanbaar: 'Onbegaanbaar (modder, water, begroeiing)',
  bewegwijzering: 'Bewegwijzering ontbreekt of klopt niet',
  werken: 'Werken of omleiding',
  gevaarlijk: 'Gevaarlijke situatie',
  routefout: 'Fout in de route of beschrijving',
  andere: 'Iets anders',
};

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const parseDate = (value: unknown) => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return undefined;
  }
  return raw;
};

const toPublicIssue = (issue: any) => ({
  id: issue.documentId,
  status: issue.issue_status === 'resolved' ? 'resolved' : 'open',
  category: issue.category,
  categoryLabel: CATEGORY_LABELS[issue.category] || CATEGORY_LABELS.andere,
  description: issue.description ?? '',
  observedOn: issue.observed_on ?? null,
  resolvedOn: issue.resolved_on ?? null,
  reporterName: issue.reporter_name || null,
  createdAt: issue.createdAt,
});

export default factories.createCoreController(UID, ({ strapi }) => {
  const notifyModerators = async (issue: any, routeTitle: string) => {
    const to = process.env.REVIEW_NOTIFY_EMAIL || process.env.SMTP_REPLY_TO || 'info@routezoeker.com';
    const adminBase = (process.env.STRAPI_ADMIN_URL || process.env.PUBLIC_URL || 'https://api.routezoeker.com').replace(/\/+$/, '');
    const adminUrl = `${adminBase}/admin/content-manager/collection-types/${UID}/${issue.documentId}`;
    const escape = (value: unknown) =>
      String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

    try {
      await strapi.plugin('email').service('email').send({
        to,
        ...(issue.reporter_email ? { replyTo: issue.reporter_email } : {}),
        subject: `Probleem gemeld op ${routeTitle}: ${CATEGORY_LABELS[issue.category] || issue.category}`,
        html: `<p>Er is een nieuw probleem gemeld op een route.</p>
<p><strong>Route:</strong> ${escape(routeTitle)}<br>
<strong>Soort:</strong> ${escape(CATEGORY_LABELS[issue.category] || issue.category)}<br>
<strong>Vastgesteld op:</strong> ${escape(issue.observed_on || 'niet ingevuld')}<br>
<strong>Door:</strong> ${escape(issue.reporter_name || 'anoniem')}${issue.reporter_email ? ` (${escape(issue.reporter_email)})` : ''}</p>
<blockquote>${escape(issue.description).replace(/\n/g, '<br>')}</blockquote>
<p><a href="${adminUrl}">Bekijk in Strapi</a>: zet <em>issue_status</em> op <em>open</em> om de melding op de routepagina te tonen, of op <em>rejected</em> om ze te verbergen.</p>`,
      });
    } catch (error) {
      strapi.log.warn('[route-issue] notificatiemail kon niet verstuurd worden', error);
    }
  };

  return {
    async listFor(ctx) {
      const documentId = String(ctx.params.documentId ?? '').trim();
      if (!documentId) return ctx.badRequest('Route ontbreekt.');

      const since = new Date(Date.now() - RESOLVED_VISIBLE_DAYS * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const issues = await strapi.documents(UID).findMany({
        filters: {
          route: { documentId },
          $or: [
            { issue_status: 'open' },
            {
              issue_status: 'resolved',
              $or: [{ resolved_on: { $gte: since } }, { resolved_on: { $null: true }, updatedAt: { $gte: since } }],
            },
          ],
        },
        fields: ['issue_status', 'category', 'description', 'observed_on', 'resolved_on', 'reporter_name', 'createdAt', 'updatedAt'],
        sort: { createdAt: 'desc' },
        limit: 50,
      } as any);

      const data = issues.map(toPublicIssue);
      return {
        data,
        meta: {
          open: data.filter((issue) => issue.status === 'open').length,
          resolved: data.filter((issue) => issue.status === 'resolved').length,
        },
      };
    },

    async submit(ctx) {
      const body = (ctx.request.body ?? {}) as Record<string, unknown>;
      const routeDocumentId = String(body.routeDocumentId ?? '').trim();
      const category = String(body.category ?? '').trim();
      const description = String(body.description ?? '').trim();
      const reporterName = String(body.name ?? '').trim().slice(0, 80);
      const reporterEmail = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
      const observedOn = parseDate(body.observedOn);

      if (!routeDocumentId) return ctx.badRequest('Route ontbreekt.');
      if (!(CATEGORIES as readonly string[]).includes(category)) {
        return ctx.badRequest('Kies wat er aan de hand is.');
      }
      if (description.length < MIN_TEXT_LENGTH) {
        return ctx.badRequest(`Beschrijf het probleem in minstens ${MIN_TEXT_LENGTH} tekens.`);
      }
      if (description.length > MAX_TEXT_LENGTH) {
        return ctx.badRequest(`Je melding mag maximaal ${MAX_TEXT_LENGTH} tekens lang zijn.`);
      }
      if (reporterEmail && !isEmail(reporterEmail)) return ctx.badRequest('Dat e-mailadres klopt niet.');
      if (observedOn === undefined) return ctx.badRequest('De datum is ongeldig.');

      const route: any = await strapi.documents('api::route.route').findOne({
        documentId: routeDocumentId,
        locale: CONTENT_LOCALE,
        status: 'published',
        fields: ['title'],
      } as any);
      if (!route) return ctx.notFound('Deze route bestaat niet (meer).');

      const issue = await strapi.documents(UID).create({
        data: {
          issue_status: 'pending',
          route: { connect: [{ documentId: routeDocumentId, locale: CONTENT_LOCALE }] },
          category,
          description,
          observed_on: observedOn,
          reporter_name: reporterName || null,
          reporter_email: reporterEmail || null,
        },
      } as any);

      void notifyModerators(issue, String(route.title ?? ''));

      ctx.status = 201;
      return { ok: true, status: 'pending' };
    },
  };
});
