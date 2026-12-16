import type { Core } from '@strapi/strapi';

import { mailsFor } from './crm-mailer';
import { getCrmSettings, type CrmSettings, type PageCheck } from './crm-settings';
import { computeTotals, getOverview as getInvoicingOverview, getSettings as getInvoiceSettings, invoiceLines } from './partner-invoicing';

// CRM: partners (lijst, detail, paginascore, notities) en losse proforma's.

const PARTNER = 'api::partner.partner';
const SUB = 'api::partner-subscription.partner-subscription';
const INVOICE = 'api::partner-invoice.partner-invoice';
const NOTE = 'api::crm-note.crm-note';

const FACILITIES = [
  'has_terrace',
  'has_bike_parking',
  'has_ebike_charging',
  'has_dogs_welcome',
  'has_public_toilet',
  'has_water_refill',
  'has_groups_welcome',
];

export type PageTodo = { key: PageCheck; title: string; text: string; ok: boolean };

const plain = (value: unknown) =>
  String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_>`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Wat een partner nog kan aanvullen op zijn pagina (volgens de instellingen). */
export const pageChecks = (partner: any, settings: CrmSettings): { score: number; todos: PageTodo[] } => {
  const horeca = partner.universe === 'Horeca';
  const photos = (Array.isArray(partner.gallery) ? partner.gallery.length : 0) + (partner.cover_image ? 1 : 0);
  const description = plain(partner.description).length;
  const hasHours = Array.isArray(partner.opening_hours) && partner.opening_hours.length > 0;
  const all: (PageTodo & { applies: boolean })[] = [
    {
      key: 'photos',
      applies: true,
      ok: photos >= settings.minPhotos,
      title: photos >= settings.minPhotos ? "Foto's" : `Voeg ${settings.minPhotos - photos} foto${settings.minPhotos - photos === 1 ? '' : "'s"} toe`,
      text: `Je hebt er nu ${photos}. Pagina's met ${settings.minPhotos} of meer foto's worden vaker aangeklikt.`,
    },
    {
      key: 'description',
      applies: true,
      ok: description >= settings.minDescription,
      title: description >= settings.minDescription ? 'Beschrijving' : 'Schrijf een uitgebreidere beschrijving',
      text: 'Vertel wat wandelaars en fietsers bij jou vinden: ligging, sfeer, ontbijt, routes vanaf de deur.',
    },
    {
      key: 'period',
      applies: true,
      ok: horeca ? hasHours : hasHours || Boolean(String(partner.opening_hours_note || '').trim()),
      title: horeca ? 'Vul je openingsuren in' : 'Vul je openingsperiode in',
      text: horeca ? 'Bezoekers zien dan of je open bent als ze passeren.' : 'Zo weet een wandelaar meteen of je open bent in de periode dat hij komt.',
    },
    {
      key: 'website',
      applies: true,
      ok: Boolean(String(partner.website_url || '').trim()),
      title: 'Voeg je website toe',
      text: 'Bezoekers klikken graag door naar je eigen site om te boeken of meer te lezen.',
    },
    {
      key: 'price',
      applies: !horeca,
      ok: Boolean(String(partner.price_indication || '').trim()),
      title: 'Geef een prijsindicatie',
      text: 'Bv. "vanaf € 95 per nacht". Zo weten bezoekers meteen of je in hun budget past.',
    },
    {
      key: 'facilities',
      applies: true,
      ok: FACILITIES.some((f) => partner[f] === true),
      title: 'Duid je voorzieningen aan',
      text: 'Fietsenstalling, laadpunt, honden welkom… Wandelaars en fietsers zoeken daarop.',
    },
    {
      key: 'contact',
      applies: true,
      ok: Boolean(String(partner.phone || '').trim() || String(partner.email || '').trim()),
      title: 'Vul je telefoon of e-mail in',
      text: 'Dan kunnen bezoekers je rechtstreeks contacteren.',
    },
  ];
  const active = all.filter((c) => c.applies && settings.checks[c.key]);
  const okCount = active.filter((c) => c.ok).length;
  return {
    score: active.length ? Math.round((okCount / active.length) * 100) : 100,
    todos: active.map(({ applies, ...c }) => c),
  };
};

const PARTNER_FIELDS = [
  'documentId',
  'name',
  'slug',
  'universe',
  'type',
  'description',
  'website_url',
  'phone',
  'email',
  'opening_hours_note',
  'price_indication',
  ...FACILITIES,
];

const loadPartners = (strapi: Core.Strapi, where: any = {}) =>
  strapi.db.query(PARTNER).findMany({
    where: { publishedAt: { $notNull: true }, locale: 'nl', ...where },
    select: PARTNER_FIELDS,
    populate: {
      gallery: { select: ['id'] },
      cover_image: { select: ['id'] },
      opening_hours: true,
      address: { populate: { city: { select: ['name'] } } },
      partner_subscription: { select: ['documentId', 'package', 'status_subscription', 'end_date', 'no_auto_renewal', 'contact_email'] },
      managers: { select: ['id', 'email'] },
    },
    orderBy: { name: 'asc' },
  });

const cityOf = (p: any) => {
  const a = Array.isArray(p.address) ? p.address[0] : p.address;
  return a?.city?.name || a?.city || '';
};

export const listCrmPartners = async (strapi: Core.Strapi) => {
  const [partners, settings, inv] = await Promise.all([loadPartners(strapi), getCrmSettings(strapi), getInvoicingOverview(strapi)]);
  const subsByDoc = new Map((inv.subscriptions as any[]).map((s) => [s.documentId, s]));
  const today = inv.today;
  const horizon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const rows = partners.map((p: any) => {
    const sub = p.partner_subscription ? subsByDoc.get(p.partner_subscription.documentId) : null;
    const page = pageChecks(p, settings);
    const invoices = (inv.invoices as any[]).filter((i) => sub && i.subscriptionDocumentId === sub.documentId);
    const open = invoices.find((i) => i.status === 'concept' || i.status === 'verstuurd');
    const toBook = invoices.find((i) => i.toBook);
    const nextRun = sub?.nextRun ? String(sub.nextRun).slice(0, 10) : null;
    return {
      documentId: p.documentId,
      name: p.name,
      slug: p.slug,
      universe: p.universe,
      type: p.type,
      city: cityOf(p),
      package: p.partner_subscription?.package || null,
      status: p.partner_subscription?.status_subscription || null,
      nextRun,
      renewSoon: Boolean(nextRun && nextRun <= horizon && sub?.status === 'active'),
      noAutoRenewal: Boolean(sub?.noAutoRenewal),
      score: page.score,
      todo: page.todos.filter((t) => !t.ok).length,
      invoice: open ? (open.overdue ? 'vervallen' : 'open') : toBook ? 'te boeken' : invoices.length ? 'betaald' : null,
      email: sub?.email || p.email || '',
      managers: (p.managers || []).length,
    };
  });
  return { today, rows };
};

const FRONT = () => (process.env.FRONTEND_URL || 'https://www.routezoeker.com').replace(/\/$/, '');

/** Statistieken uit de website (MySQL van de front), via een geheime sleutel. */
export const fetchPartnerStats = async (documentId: string, from?: string | null) => {
  const secret = process.env.CRM_SECRET;
  if (!secret) return { available: false, reason: 'CRM_SECRET is niet ingesteld' };
  try {
    const url = `${FRONT()}/api/crm/partner-stats/${encodeURIComponent(documentId)}${from ? `?from=${encodeURIComponent(from)}` : ''}`;
    const res = await fetch(url, { headers: { 'x-crm-secret': secret }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { available: false, reason: `Website antwoordt ${res.status}` };
    return { available: true, ...((await res.json()) as Record<string, unknown>) };
  } catch (error: any) {
    return { available: false, reason: error?.message || 'Website niet bereikbaar' };
  }
};

export const getCrmPartner = async (strapi: Core.Strapi, documentId: string) => {
  const [rows, settings, inv] = await Promise.all([
    loadPartners(strapi, { documentId }),
    getCrmSettings(strapi),
    getInvoicingOverview(strapi),
  ]);
  const p: any = rows[0];
  if (!p) throw new Error('Partner niet gevonden (is hij gepubliceerd?)');
  const sub = p.partner_subscription ? (inv.subscriptions as any[]).find((s) => s.documentId === p.partner_subscription.documentId) : null;
  const invoices = (inv.invoices as any[]).filter(
    (i) => (sub && i.subscriptionDocumentId === sub.documentId) || i.partnerDocumentId === p.documentId,
  );
  const notes = await strapi.db.query(NOTE).findMany({
    where: { target_type: 'partner', target_id: documentId },
    orderBy: { createdAt: 'desc' },
    limit: 100,
  });
  const page = pageChecks(p, settings);
  const stats = await fetchPartnerStats(documentId, sub?.firstRun ? String(sub.firstRun).slice(0, 10) : null);
  return {
    today: inv.today,
    partner: {
      documentId: p.documentId,
      name: p.name,
      slug: p.slug,
      universe: p.universe,
      type: p.type,
      city: cityOf(p),
      website: p.website_url || '',
      phone: p.phone || '',
      email: p.email || '',
      managers: (p.managers || []).map((m: any) => m.email),
      url: `${FRONT()}/${p.universe === 'Horeca' ? 'horeca' : 'logies'}/${p.slug}`,
      editUrl: `/content-manager/collection-types/${PARTNER}/${p.documentId}`,
    },
    subscription: sub
      ? {
          documentId: sub.documentId,
          package: sub.package,
          status: sub.status,
          firstRun: sub.firstRun,
          nextRun: sub.nextRun,
          endDate: sub.endDate,
          noAutoRenewal: sub.noAutoRenewal,
          price: sub.price,
          discount: sub.discount,
          email: sub.email,
          billingName: sub.billingName,
          billingAddress: sub.billingAddress,
          billingVat: sub.billingVat,
          editUrl: `/content-manager/collection-types/${SUB}/${sub.documentId}`,
        }
      : null,
    page,
    invoices: invoices.map((i) => ({
      id: i.id,
      number: i.number,
      status: i.status,
      date: i.invoiceDate,
      total: i.total,
      overdue: i.overdue,
      toBook: i.toBook,
      octopus: i.octopus,
    })),
    notes: notes.map((n: any) => ({ id: n.id, kind: n.kind, text: n.text, author: n.author, date: n.createdAt })),
    stats,
    mails: await mailsFor(strapi, 'partner', documentId),
  };
};

export const addNote = async (strapi: Core.Strapi, body: any, user?: any) => {
  const targetType = body.targetType === 'prospect' ? 'prospect' : body.targetType === 'partner' ? 'partner' : null;
  const targetId = String(body.targetId || '').trim();
  const text = String(body.text || '').trim();
  if (!targetType || !targetId) throw new Error('Onbekende partner of prospect');
  if (!text) throw new Error('Schrijf eerst een notitie');
  return strapi.db.query(NOTE).create({
    data: {
      target_type: targetType,
      target_id: targetId,
      kind: 'notitie',
      text: text.slice(0, 5000),
      author: user ? [user.firstname, user.lastname].filter(Boolean).join(' ') || user.email : null,
    },
  });
};

export const deleteNote = (strapi: Core.Strapi, id: number) => strapi.db.query(NOTE).delete({ where: { id } });

/** Tijdlijnregel toevoegen vanuit andere onderdelen (mail verstuurd, fase gewijzigd…). */
export const logNote = (strapi: Core.Strapi, targetType: 'partner' | 'prospect', targetId: string, kind: string, text: string) =>
  strapi.db.query(NOTE).create({ data: { target_type: targetType, target_id: targetId, kind, text: text.slice(0, 5000) } });

// ---------- losse proforma ----------

const round2 = (n: number) => Math.round(n * 100) / 100;
const todayStr = () => new Date().toISOString().slice(0, 10);
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Proforma met vrije regels, voor een partner of een andere klant.
 * Regels: [{ description, qty, price }] met prijzen excl. btw. Btw = instelling (21%),
 * behalve met `vatRate` (bv. 0 voor een buitenlandse klant met btw-nummer).
 */
export const createFreeInvoice = async (strapi: Core.Strapi, body: any) => {
  const settings = await getInvoiceSettings(strapi);
  const name = String(body.name || '').trim();
  if (!name) throw new Error('Geef de naam van de klant');
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  const lines = rawLines
    .map((l: any) => {
      const qty = Number(String(l.qty ?? 1).replace(',', '.')) || 1;
      const price = Number(String(l.price ?? '').replace(',', '.'));
      const description = String(l.description || '').trim();
      return { description: qty !== 1 ? `${description} (${qty} ×)` : description, qty, price, amount_excl: round2(qty * price), discount: 0 };
    })
    .filter((l: any) => l.description && Number.isFinite(l.price) && l.price !== 0);
  if (!lines.length) throw new Error('Voeg minstens één regel met omschrijving en prijs toe');
  const vatRate = body.vatRate !== undefined && body.vatRate !== '' ? Number(body.vatRate) : Number(settings.vat_rate);
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 30) throw new Error('Ongeldig btw-tarief');
  const excl = round2(lines.reduce((sum: number, l: any) => sum + l.amount_excl, 0));
  const totals = computeTotals(excl, 0, vatRate, false);
  const last = await strapi.db.query(INVOICE).findOne({ orderBy: { number: 'desc' }, select: ['number'] });
  const lastNumber = Number(last?.number) || 0;
  // Zelfde nummering als de gewone proforma's (JJJJMMDD + volgnummer).
  const number =
    String(lastNumber).length === 12
      ? Number(`${todayStr().replace(/-/g, '')}${String(((lastNumber % 10000) + 1) % 10000).padStart(4, '0')}`)
      : lastNumber + 1;
  const invoiceDate = todayStr();
  const days = Number(body.dueDays) > 0 ? Number(body.dueDays) : settings.payment_term_days || 30;
  const partnerDocumentId = body.partnerDocumentId ? String(body.partnerDocumentId) : null;
  let subscriptionDocumentId: string | null = null;
  if (partnerDocumentId) {
    const p: any = await strapi.db.query(PARTNER).findOne({
      where: { documentId: partnerDocumentId },
      populate: { partner_subscription: { select: ['documentId'] } },
    });
    subscriptionDocumentId = p?.partner_subscription?.documentId || null;
  }
  return strapi.db.query(INVOICE).create({
    data: {
      number,
      status_invoice: 'concept',
      partner_name: name,
      partner_document_id: partnerDocumentId,
      // Bewust geen subscription_document_id: een losse proforma verlengt geen abonnement.
      subscription_document_id: null,
      invoice_date: invoiceDate,
      due_date: addDays(invoiceDate, days),
      description: lines.map((l: any) => l.description).join(', '),
      price: excl,
      discount: 0,
      vat_rate: vatRate,
      ...totals,
      billing_name: name,
      billing_address: String(body.address || '').trim() || null,
      billing_vat: String(body.vat || '').trim() || null,
      billing_email: String(body.email || '').trim() || null,
      reminder_count: 0,
      renewed_subscription: false,
      lines: lines.map((l: any) => ({ description: l.description, price: l.price * l.qty, discount: 0, vat_rate: vatRate, amount_excl: l.amount_excl })),
      notes: subscriptionDocumentId ? `Losse proforma voor partner (abonnement ${subscriptionDocumentId} niet verlengd)` : 'Losse proforma',
      history: `${new Date().toISOString().slice(0, 16).replace('T', ' ')} Losse proforma aangemaakt`,
    },
  });
};

export { invoiceLines };
