import type { Core } from '@strapi/strapi';

import { mailsFor, reactionsFor } from './crm-mailer';

// CRM: prospects als bord (fases) en detail. Versturen gebeurt via prospect-mailer.ts.

const PROSPECT = 'api::prospect.prospect';
const NOTE = 'api::crm-note.crm-note';

export const STAGES = ['nieuw', 'gemaild', 'opgevolgd', 'in_gesprek', 'partner', 'niet_geinteresseerd', 'niet_contacteren'] as const;
const BOARD = ['nieuw', 'gemaild', 'opgevolgd', 'in_gesprek', 'partner'];

const CARD_FIELDS = [
  'documentId',
  'name',
  'stage',
  'priority',
  'follow_up_at',
  'city',
  'province',
  'type',
  'segment',
  'email',
  'walk_routes_15km',
  'bike_routes_15km',
  'score',
  'rank',
  'mailed_at',
  'last_mailed_at',
  'mail_count',
  'last_mail_result',
  'natuurhuisje',
];

const buildWhere = (q: any) => {
  const where: any = { $and: [] as any[] };
  if (q.priority && ['A', 'B', 'C'].includes(q.priority)) where.$and.push({ priority: q.priority });
  if (q.segment && ['logies', 'horeca'].includes(q.segment)) where.$and.push({ segment: q.segment });
  if (q.province) where.$and.push({ province: q.province });
  if (q.type) where.$and.push({ type: q.type });
  if (q.natuurhuisje === 'true') where.$and.push({ natuurhuisje: true });
  if (q.email !== 'false') where.$and.push({ email: { $notNull: true, $ne: '' } });
  const search = String(q.q || '').trim();
  if (search) where.$and.push({ $or: [{ name: { $containsi: search } }, { city: { $containsi: search } }, { email: { $containsi: search } }] });
  return where.$and.length ? where : {};
};

export const getProspectBoard = async (strapi: Core.Strapi, q: any) => {
  const base = buildWhere(q);
  const limit = Math.min(Number(q.limit) || 30, 100);
  const columns = await Promise.all(
    BOARD.map(async (stage) => {
      const where = { ...base, stage };
      const [count, items] = await Promise.all([
        strapi.db.query(PROSPECT).count({ where }),
        strapi.db.query(PROSPECT).findMany({
          where,
          select: CARD_FIELDS,
          // Nieuw: beste eerst. Andere fases: eerst wie opgevolgd moet worden.
          orderBy: stage === 'nieuw' ? [{ rank: 'asc' }, { score: 'desc' }] : [{ follow_up_at: 'asc' }, { last_mailed_at: 'desc' }],
          limit,
        }),
      ]);
      const reactions = stage === 'nieuw' ? new Map() : await reactionsFor(strapi, items.map((i: any) => i.documentId));
      return { stage, count, items: items.map((i: any) => ({ ...i, reaction: reactions.get(i.documentId) || null })) };
    }),
  );
  const [provinces, types] = await Promise.all([
    strapi.db.connection('prospects').distinct('province').whereNotNull('province').orderBy('province'),
    strapi.db.connection('prospects').distinct('type').whereNotNull('type').orderBy('type'),
  ]).catch(() => [[], []] as any);
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const sentToday = await strapi.db.query(PROSPECT).count({ where: { last_mailed_at: { $gte: start.toISOString() } } });
  const template: any = await strapi.db.query('api::prospect-mail-template.prospect-mail-template').findOne({ select: ['max_per_day'] });
  return {
    today,
    sentToday,
    maxPerDay: template?.max_per_day || 25,
    columns,
    provinces: (provinces as any[]).map((r) => r.province).filter(Boolean),
    types: (types as any[]).map((r) => r.type).filter(Boolean),
  };
};

export const getProspect = async (strapi: Core.Strapi, documentId: string) => {
  const p: any = await strapi.db.query(PROSPECT).findOne({ where: { documentId } });
  if (!p) throw new Error('Prospect niet gevonden');
  const notes = await strapi.db.query(NOTE).findMany({
    where: { target_type: 'prospect', target_id: documentId },
    orderBy: { createdAt: 'desc' },
    limit: 100,
  });
  const { unsubscribe_token, ...prospect } = p;
  return {
    prospect: { ...prospect, editUrl: `/content-manager/collection-types/${PROSPECT}/${documentId}` },
    notes: notes.map((n: any) => ({ id: n.id, kind: n.kind, text: n.text, author: n.author, date: n.createdAt })),
    mails: await mailsFor(strapi, 'prospect', documentId),
  };
};

const day = (value: unknown) => {
  const s = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** Fase, prioriteit of opvolgdatum aanpassen (één of meerdere prospects). */
export const updateProspects = async (strapi: Core.Strapi, body: any) => {
  const ids: string[] = (Array.isArray(body.documentIds) ? body.documentIds : [body.documentId]).filter(Boolean).map(String).slice(0, 500);
  if (!ids.length) throw new Error('Geen prospect gekozen');
  const data: any = {};
  if (body.stage !== undefined) {
    if (!STAGES.includes(body.stage)) throw new Error('Onbekende fase');
    data.stage = body.stage;
  }
  if (body.priority !== undefined) {
    if (!['A', 'B', 'C', null].includes(body.priority)) throw new Error('Onbekende prioriteit');
    data.priority = body.priority;
  }
  if (body.followUpAt !== undefined) data.follow_up_at = body.followUpAt ? day(body.followUpAt) : null;
  if (!Object.keys(data).length) throw new Error('Niets te wijzigen');
  const rows = await strapi.db.query(PROSPECT).findMany({ where: { documentId: { $in: ids } }, select: ['id', 'documentId', 'stage'] });
  for (const row of rows as any[]) {
    await strapi.db.query(PROSPECT).update({ where: { id: row.id }, data });
    if (data.stage && data.stage !== row.stage) {
      await strapi.db.query(NOTE).create({
        data: { target_type: 'prospect', target_id: row.documentId, kind: 'fase', text: `Fase: ${row.stage || '–'} → ${data.stage}` },
      });
    }
  }
  return { updated: rows.length };
};
