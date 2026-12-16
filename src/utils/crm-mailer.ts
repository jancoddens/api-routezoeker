import crypto from 'node:crypto';
import type { Core } from '@strapi/strapi';

import { fetchPartnerStats, logNote, pageChecks } from './crm-partners';
import { getCrmSettings } from './crm-settings';
import { getOverview as getInvoicingOverview, getSettings as getInvoiceSettings } from './partner-invoicing';

// Mailmotor van het CRM: losse mails, maandmail partners, nieuwsbrief.
// - Altijd eerst droogloop en testmail; versturen kan pas als de testmail van precies
//   deze versie verstuurd is. Noodstop: CRM > Instellingen > Mails versturen.
// - Elke ontvanger krijgt een eigen token: open (pixel), kliks (ondertekende
//   doorverwijzing) en afmelden lopen via api.routezoeker.com/api/m/... (zelfde domein
//   als de afzender, dus geen extra spamrisico). Links naar routezoeker.com krijgen UTM-tags.
// - Afmelden met één klik (List-Unsubscribe + List-Unsubscribe-Post).

const MAIL = 'api::crm-mail.crm-mail';
const RECIPIENT = 'api::crm-recipient.crm-recipient';
const SUPPRESSION = 'api::crm-suppression.crm-suppression';
const PROSPECT = 'api::prospect.prospect';
const PARTNER = 'api::partner.partner';
const SUBSCRIBER = 'api::newsletter-subscription.newsletter-subscription';
const ROUTE = 'api::route.route';

const apiUrl = () => (process.env.API_PUBLIC_URL || 'https://api.routezoeker.com').replace(/\/+$/, '');
const siteUrl = () => (process.env.FRONTEND_URL || 'https://www.routezoeker.com').replace(/\/+$/, '');
const secret = () => process.env.CRM_SECRET || process.env.ADMIN_JWT_SECRET || 'routezoeker-crm';

export type Kind = 'losse' | 'maandmail' | 'nieuwsbrief' | 'prospect';
type TargetType = 'partner' | 'prospect' | 'abonnee' | 'adres';
type Scope = 'alles' | 'prospects' | 'partners' | 'nieuwsbrief';

export type Block =
  | { type: 'text'; title?: string; body: string }
  | { type: 'button'; label: string; url: string }
  | { type: 'image'; url: string; alt?: string }
  | { type: 'todos'; title?: string; intro?: string }
  | { type: 'news'; title?: string; items: { tag?: string; title: string; text?: string; url?: string; only?: 'logies' | 'horeca' }[] }
  | { type: 'route'; title?: string; documentId: string; text?: string }
  | { type: 'agenda'; title?: string; items: { date: string; text: string }[] }
  | { type: 'partner'; title?: string; documentId: string; text?: string }
  | { type: 'stats'; title?: string };

export type Audience =
  | { type: 'partners'; packages?: string[]; universe?: 'Logie' | 'Horeca' | ''; documentIds?: string[] }
  | { type: 'prospects'; documentIds: string[] }
  | { type: 'abonnees'; interest?: 'beide' | 'wandelen' | 'fietsen' }
  | { type: 'adressen'; emails: string[] };

type Recipient = {
  email: string;
  name: string;
  targetType: TargetType;
  targetId: string;
  ctx: any;
};

const scopeFor = (kind: Kind, targetType: TargetType): Scope =>
  targetType === 'prospect' ? 'prospects' : targetType === 'partner' ? 'partners' : kind === 'nieuwsbrief' || targetType === 'abonnee' ? 'nieuwsbrief' : 'alles';

const cleanEmail = (value: unknown) => String(value || '').trim().toLowerCase();
const isEmail = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const escapeHtml = (value: string) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export const mailHash = (mail: any) =>
  crypto
    .createHash('sha1')
    .update(JSON.stringify([mail.subject || '', mail.sender || '', mail.blocks || [], mail.audience || {}]))
    .digest('hex');

// ---------- links, UTM en tracking ----------

const slugify = (value: string) =>
  String(value || 'link')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'link';

export const withUtm = (url: string, campaign: string, content: string) => {
  try {
    const u = new URL(url);
    if (!/(^|\.)routezoeker\.com$/i.test(u.hostname)) return url;
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'crm');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'email');
    if (campaign && !u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', campaign);
    if (content && !u.searchParams.has('utm_content')) u.searchParams.set('utm_content', slugify(content));
    return u.toString();
  } catch {
    return url;
  }
};

const sign = (token: string, url: string) => crypto.createHmac('sha256', secret()).update(`${token}|${url}`).digest('base64url').slice(0, 22);

export const trackedUrl = (token: string, url: string, label: string) =>
  `${apiUrl()}/api/m/c/${token}?u=${Buffer.from(url).toString('base64url')}&l=${encodeURIComponent(label.slice(0, 60))}&s=${sign(token, url)}`;

export const verifyClick = (token: string, u: string, s: string) => {
  try {
    const url = Buffer.from(String(u || ''), 'base64url').toString('utf8');
    if (!/^https?:\/\//i.test(url)) return null;
    const expected = sign(token, url);
    if (!s || s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return null;
    return url;
  } catch {
    return null;
  }
};

const openUrl = (token: string) => `${apiUrl()}/api/m/o/${token}`;
export const unsubscribeLink = (token: string) => `${apiUrl()}/api/m/u/${token}`;

/** Alle links in de HTML: UTM erbij en via de klik-tracking (behalve afmelden). */
const trackLinks = (html: string, token: string | null, campaign: string) =>
  html.replace(/<a ([^>]*?)href="(https?:\/\/[^"]+)"([^>]*)>([\s\S]*?)<\/a>/g, (all, pre, href, post, inner) => {
    if (href.includes('/api/m/u/') || href.includes('/unsubscribe')) return all;
    const label = String(inner).replace(/<[^>]+>/g, '').trim() || 'link';
    const target = withUtm(href.replace(/&amp;/g, '&'), campaign, label);
    const final = token ? trackedUrl(token, target, label) : target;
    return `<a ${pre}href="${escapeHtml(final)}"${post}>${inner}</a>`;
  });

// ---------- tekst naar HTML ----------

const GREEN = '#2f6846';

const inline = (text: string) =>
  escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, `<a href="$2" style="color:${GREEN}">$1</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, `$1<a href="$2" style="color:${GREEN}">$2</a>`);

/** Eenvoudige opmaak: lege regel = nieuwe alinea, "- " = lijst, **vet**, [tekst](link). */
export const markdownLite = (text: string) =>
  String(text || '')
    .trim()
    .split(/\n\s*\n/)
    .map((para) => {
      const lines = para.split('\n');
      if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
        return `<ul style="margin:0 0 14px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 4px">${inline(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p style="margin:0 0 14px">${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');

const fill = (text: string, vars: Record<string, string>) =>
  String(text || '').replace(/\{(naam|zaak|gemeente|email)\}/g, (_, key) => vars[key] || '');

const h2 = (title: string) =>
  `<h2 style="margin:26px 0 10px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#6b766e">${escapeHtml(title)}</h2>`;
const button = (label: string, url: string) =>
  `<p style="margin:18px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 20px;border-radius:6px">${escapeHtml(label)}</a></p>`;

// ---------- blokken ----------

type RenderCtx = {
  kind: Kind;
  vars: Record<string, string>;
  partner?: any;
  universe?: string;
  todos?: { title: string; text: string; ok: boolean }[];
  stats?: any;
  routes: Map<string, any>;
  partners: Map<string, any>;
};

const routeUrl = (r: any) => `${siteUrl()}/${r.theme?.slug || 'routes'}/${r.slug}`;
const mediaUrl = (m: any) => (m?.url ? (String(m.url).startsWith('http') ? m.url : `${apiUrl()}${m.url}`) : null);

const renderBlock = (b: Block, c: RenderCtx): { html: string; text: string; empty?: boolean } => {
  switch (b.type) {
    case 'text': {
      const body = fill(b.body, c.vars);
      return {
        html: `${b.title ? `<h1 style="margin:22px 0 10px;font-size:22px;line-height:1.25;color:#1f2a22">${escapeHtml(fill(b.title, c.vars))}</h1>` : ''}${markdownLite(body)}`,
        text: `${b.title ? `${fill(b.title, c.vars)}\n\n` : ''}${body}`,
      };
    }
    case 'button':
      return b.url ? { html: button(fill(b.label, c.vars), b.url), text: `${b.label}: ${b.url}` } : { html: '', text: '', empty: true };
    case 'image':
      return b.url
        ? { html: `<p style="margin:0 0 14px"><img src="${escapeHtml(b.url)}" alt="${escapeHtml(b.alt || '')}" width="568" style="max-width:100%;height:auto;border-radius:6px;display:block"></p>`, text: '' }
        : { html: '', text: '', empty: true };
    case 'todos': {
      const open = (c.todos || []).filter((t) => !t.ok);
      if (!c.todos || !open.length) return { html: '', text: '', empty: true };
      const editUrl = `${siteUrl()}/mijn-logies`;
      const rows = (c.todos || [])
        .map(
          (t) =>
            `<tr><td style="width:30px;padding:10px 0;vertical-align:top;border-top:1px solid #e3e6e1"><span style="display:inline-block;width:20px;height:20px;border:2px solid ${GREEN};border-radius:12px;text-align:center;line-height:20px;font-size:12px;font-weight:bold;${t.ok ? `background:${GREEN};color:#fff` : `color:${GREEN}`}">${t.ok ? '✓' : '•'}</span></td><td style="padding:10px 0;vertical-align:top;border-top:1px solid #e3e6e1;font-size:14px;line-height:1.5;color:#3c4a40"><strong style="color:${t.ok ? '#6b766e' : '#1f2a22'}">${escapeHtml(t.ok ? t.title.replace(/^(Voeg \d+ foto'?s? toe|Voeg je |Vul je |Schrijf een |Geef een |Duid je )/, '') || t.title : t.title)}</strong>${t.ok ? '' : `<br>${escapeHtml(t.text)}`}</td></tr>`,
        )
        .join('');
      return {
        html: `${b.title ? h2(b.title) : ''}${b.intro ? markdownLite(fill(b.intro, c.vars)) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>${button('Vul je pagina aan', editUrl)}`,
        text: `${b.title ? `${b.title}\n` : ''}${open.map((t) => `- ${t.title}: ${t.text}`).join('\n')}\nVul je pagina aan: ${editUrl}`,
      };
    }
    case 'news': {
      const items = (b.items || []).filter((i) => i.title && (!i.only || !c.universe || (i.only === 'horeca') === (c.universe === 'Horeca')));
      if (!items.length) return { html: '', text: '', empty: true };
      return {
        html: `${h2(b.title || 'Nieuw op Routezoeker')}${items
          .map(
            (i) =>
              `<div style="padding:10px 0;border-top:1px solid #e3e6e1">${i.tag ? `<span style="display:inline-block;padding:1px 6px;border-radius:3px;background:#e7f0e4;color:${GREEN};font-size:11px;font-weight:bold;margin-right:6px">${escapeHtml(i.tag)}</span>` : ''}<strong style="font-size:15px;color:#1f2a22">${escapeHtml(i.title)}</strong>${i.text ? `<div style="font-size:14px;line-height:1.5;color:#3c4a40;margin-top:4px">${inline(i.text)}${i.url ? ` <a href="${escapeHtml(i.url)}" style="color:${GREEN}">Lees meer</a>` : ''}</div>` : i.url ? ` <a href="${escapeHtml(i.url)}" style="color:${GREEN}">Lees meer</a>` : ''}</div>`,
          )
          .join('')}`,
        text: `${b.title || 'Nieuw op Routezoeker'}\n${items.map((i) => `- ${i.title}${i.text ? `: ${i.text}` : ''}${i.url ? ` (${i.url})` : ''}`).join('\n')}`,
      };
    }
    case 'route': {
      const r = c.routes.get(b.documentId);
      if (!r) return { html: '', text: '', empty: true };
      const start = Array.isArray(r.route_start_locations) ? r.route_start_locations[0] : null;
      const meta = [r.theme?.title, start?.distance_km ? `${String(Number(start.distance_km).toFixed(1)).replace('.', ',')} km` : null, r.knooppunten ? `knooppunten ${r.knooppunten}` : null]
        .filter(Boolean)
        .join(' · ');
      const img = mediaUrl(r.cover_image);
      const url = routeUrl(r);
      return {
        html: `${h2(b.title || 'Route van de week')}<div style="border:1px solid #e3e6e1;border-radius:6px;overflow:hidden">${img ? `<img src="${escapeHtml(img)}" alt="" width="568" style="width:100%;height:auto;display:block">` : ''}<div style="padding:14px 16px"><strong style="font-size:16px;color:#1f2a22">${escapeHtml(r.title)}</strong><div style="font-size:13px;color:#6b766e;margin-top:3px">${escapeHtml(meta)}</div>${b.text || r.excerpt ? `<div style="font-size:14px;line-height:1.5;color:#3c4a40;margin-top:8px">${inline(b.text || r.excerpt)}</div>` : ''}${button('Bekijk de route', url)}</div></div>`,
        text: `${b.title || 'Route van de week'}: ${r.title} (${meta})\n${url}`,
      };
    }
    case 'agenda': {
      const items = (b.items || []).filter((i) => i.date && i.text);
      if (!items.length) return { html: '', text: '', empty: true };
      return {
        html: `${h2(b.title || 'Agenda')}${items
          .map((i) => `<div style="padding:8px 0;border-top:1px solid #e3e6e1;font-size:14px;color:#3c4a40"><strong style="display:inline-block;width:70px;color:#1f2a22">${escapeHtml(i.date)}</strong>${inline(i.text)}</div>`)
          .join('')}`,
        text: `${b.title || 'Agenda'}\n${items.map((i) => `- ${i.date}: ${i.text}`).join('\n')}`,
      };
    }
    case 'partner': {
      const p = c.partners.get(b.documentId);
      if (!p) return { html: '', text: '', empty: true };
      const url = `${siteUrl()}/${p.universe === 'Horeca' ? 'horeca' : 'logies'}/${p.slug}`;
      return {
        html: `<div style="margin-top:20px;padding:12px 14px;background:#f7f9f6;border-radius:6px;font-size:14px;line-height:1.5;color:#3c4a40"><strong style="color:#1f2a22">${escapeHtml(b.title || p.name)}</strong> ${b.text ? inline(b.text) : ''} <a href="${escapeHtml(url)}" style="color:${GREEN}">Bekijk ${escapeHtml(p.name)}</a></div>`,
        text: `${b.title || p.name}: ${b.text || ''} ${url}`,
      };
    }
    case 'stats': {
      const s = c.stats;
      const m = s?.available && Array.isArray(s.months) ? s.months[0] : null;
      if (!m) return { html: '', text: '', empty: true };
      const cell = (value: number, label: string) =>
        `<td style="background:#f2f6f1;border-radius:6px;padding:12px 14px;width:50%"><div style="font-size:24px;font-weight:bold;color:#1f2a22">${Number(value || 0).toLocaleString('nl-BE')}</div><div style="font-size:13px;color:#5b665e">${label}</div></td>`;
      return {
        html: `${h2(b.title || 'Je cijfers')}<table role="presentation" width="100%" cellpadding="0" cellspacing="8" style="margin:0 -8px">${'<tr>' + cell(m.impressions, 'keer getoond') + cell(m.detailViews, 'bezoeken aan je pagina') + '</tr><tr>' + cell(m.websiteClicks, 'kliks naar je website') + cell(m.contactClicks, 'kliks op telefoon of e-mail') + '</tr>'}</table>`,
        text: `Je cijfers: ${m.impressions} keer getoond, ${m.detailViews} paginabezoeken, ${m.websiteClicks} kliks naar je website, ${m.contactClicks} kliks op telefoon/e-mail.`,
      };
    }
    default:
      return { html: '', text: '', empty: true };
  }
};

const footerReason = (kind: Kind, r: Recipient) => {
  if (r.targetType === 'partner') return `Je krijgt deze mail omdat ${r.name} partner is van Routezoeker.com.`;
  if (r.targetType === 'abonnee') return 'Je schreef je in voor het wandel- en fietsnieuws van Routezoeker.com.';
  if (r.targetType === 'prospect') return `Je krijgt deze mail omdat ${r.name} in de buurt van wandel- en fietsroutes ligt.`;
  return 'Je krijgt deze mail van Routezoeker.com.';
};

/** Volledige mail (HTML + tekst) voor één ontvanger. token = null voor een voorbeeld zonder tracking. */
export const renderForRecipient = async (strapi: Core.Strapi, mail: any, r: Recipient, token: string | null, shared: Partial<RenderCtx> = {}) => {
  const company = await getInvoiceSettings(strapi);
  const ctx: RenderCtx = {
    kind: mail.kind,
    vars: { naam: r.name, zaak: r.name, gemeente: r.ctx?.city || '', email: r.email },
    partner: r.ctx?.partner,
    universe: r.ctx?.partner?.universe,
    todos: r.ctx?.todos,
    stats: r.ctx?.stats,
    routes: shared.routes || new Map(),
    partners: shared.partners || new Map(),
  };
  const parts = ((mail.blocks || []) as Block[]).map((b) => renderBlock(b, ctx));
  const campaign = mail.utm_campaign || slugify(mail.name);
  const unsub = token ? unsubscribeLink(token) : `${apiUrl()}/api/m/u/voorbeeld`;
  const address = [company.company_name, String(company.company_address || '').replace(/\n/g, ', ')].filter(Boolean).join(' · ');
  const bodyHtml = parts.map((p) => p.html).join('');
  let html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(fill(mail.subject, ctx.vars))}</title></head>
<body style="margin:0;padding:0;background:#eef0ec">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0ec"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:6px">
<tr><td style="padding:26px 32px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#3c4a40">
<div style="font-size:20px;font-weight:bold;color:${GREEN}">Routezoeker</div>
${bodyHtml}
</td></tr></table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%"><tr><td style="padding:16px 32px 24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#6b766e;text-align:center">
${escapeHtml(footerReason(mail.kind, r))}<br><a href="${escapeHtml(unsub)}" style="color:#6b766e">Afmelden</a>${address ? ` · ${escapeHtml(address)}` : ''}
</td></tr></table>
</td></tr></table>
${token ? `<img src="${openUrl(token)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">` : ''}
</body></html>`;
  html = trackLinks(html, token, campaign);
  const text = `${parts
    .map((p) => p.text)
    .filter(Boolean)
    .join('\n\n')}\n\n--\n${footerReason(mail.kind, r)}\nAfmelden: ${unsub}${address ? `\n${address}` : ''}`;
  return { subject: fill(mail.subject, ctx.vars), html, text, empty: parts.every((p) => p.empty), parts };
};

// ---------- ontvangers ----------

const suppressedSet = async (strapi: Core.Strapi) => {
  const rows = await strapi.db.query(SUPPRESSION).findMany({ select: ['email', 'scope'], limit: 100000 });
  const map = new Map<string, Set<string>>();
  for (const r of rows as any[]) {
    const key = cleanEmail(r.email);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(r.scope);
  }
  return map;
};

const isSuppressed = (map: Map<string, Set<string>>, email: string, scope: Scope) => {
  const s = map.get(cleanEmail(email));
  return Boolean(s && (s.has('alles') || s.has(scope)));
};

export const resolveRecipients = async (strapi: Core.Strapi, mail: any) => {
  const audience = (mail.audience || {}) as Audience;
  const kind = mail.kind as Kind;
  const suppressed = await suppressedSet(strapi);
  const settings = await getCrmSettings(strapi);
  const recipients: Recipient[] = [];
  const skipped: { name: string; email: string; reason: string }[] = [];
  const seen = new Set<string>();
  const add = (r: Recipient) => {
    const email = cleanEmail(r.email);
    if (!email || !isEmail(email)) return skipped.push({ name: r.name, email, reason: 'geen geldig e-mailadres' });
    if (seen.has(email)) return skipped.push({ name: r.name, email, reason: 'dubbel adres' });
    if (isSuppressed(suppressed, email, scopeFor(kind, r.targetType))) return skipped.push({ name: r.name, email, reason: 'afgemeld' });
    seen.add(email);
    recipients.push({ ...r, email });
  };

  if (audience.type === 'partners') {
    const inv = await getInvoicingOverview(strapi);
    let subs = (inv.subscriptions as any[]).filter((s) => s.status === 'active' && s.package !== 'Free' && s.partnerDocumentId);
    if (audience.packages?.length) subs = subs.filter((s) => audience.packages!.includes(s.package));
    if (audience.documentIds?.length) subs = subs.filter((s) => audience.documentIds!.includes(s.partnerDocumentId));
    const partners = await strapi.db.query(PARTNER).findMany({
      where: { documentId: { $in: subs.map((s) => s.partnerDocumentId) }, publishedAt: { $notNull: true }, locale: 'nl' },
      populate: { gallery: { select: ['id'] }, cover_image: { select: ['id'] }, opening_hours: true, address: { populate: { city: { select: ['name'] } } } },
    });
    const byDoc = new Map((partners as any[]).map((p) => [p.documentId, p]));
    // Maandmail: max. één per partner per kalendermaand.
    const month = new Date().toISOString().slice(0, 7);
    const already = new Set<string>();
    if (kind === 'maandmail') {
      const mails = await strapi.db.query(MAIL).findMany({ where: { kind: 'maandmail', id: { $ne: mail.id || 0 } }, select: ['id'] });
      if (mails.length) {
        const rows = await strapi.db.query(RECIPIENT).findMany({
          where: { mail_id: { $in: mails.map((m: any) => m.id) }, status: 'verstuurd', sent_at: { $gte: `${month}-01T00:00:00.000Z` } },
          select: ['target_id'],
        });
        rows.forEach((r: any) => already.add(r.target_id));
      }
    }
    for (const s of subs) {
      const p = byDoc.get(s.partnerDocumentId);
      if (!p) continue;
      if (audience.universe && (p.universe === 'Horeca') !== (audience.universe === 'Horeca')) continue;
      if (already.has(p.documentId)) {
        skipped.push({ name: p.name, email: s.email, reason: 'kreeg deze maand al een maandmail' });
        continue;
      }
      const a = Array.isArray(p.address) ? p.address[0] : p.address;
      add({
        email: s.email || p.email,
        name: p.name,
        targetType: 'partner',
        targetId: p.documentId,
        ctx: { partner: p, city: a?.city?.name || '', todos: pageChecks(p, settings).todos, firstRun: s.firstRun },
      });
    }
  } else if (audience.type === 'prospects') {
    const ids = (audience.documentIds || []).map(String).slice(0, 5000);
    const rows = ids.length ? await strapi.db.query(PROSPECT).findMany({ where: { documentId: { $in: ids } } }) : [];
    for (const p of rows as any[]) {
      if (p.unsubscribed_at || ['niet_contacteren', 'niet_geinteresseerd', 'partner'].includes(p.stage)) {
        skipped.push({ name: p.name, email: p.email || '', reason: p.unsubscribed_at || p.stage === 'niet_contacteren' ? 'afgemeld' : `fase ${p.stage}` });
        continue;
      }
      add({ email: p.email, name: p.name, targetType: 'prospect', targetId: p.documentId, ctx: { city: p.city } });
    }
  } else if (audience.type === 'abonnees') {
    const where: any = { status: 'subscribed' };
    if (audience.interest && audience.interest !== 'beide') where.interest = { $in: [audience.interest, 'beide', null] };
    const rows = await strapi.db.query(SUBSCRIBER).findMany({ where, select: ['documentId', 'email', 'interest'], limit: 100000 });
    for (const s of rows as any[]) add({ email: s.email, name: s.email, targetType: 'abonnee', targetId: s.documentId, ctx: {} });
  } else if (audience.type === 'adressen') {
    for (const e of (audience.emails || []).slice(0, 500)) add({ email: e, name: cleanEmail(e), targetType: 'adres', targetId: cleanEmail(e), ctx: {} });
  }

  // Maandmail: wie niets aan te vullen heeft en geen nieuws krijgt, wordt overgeslagen.
  const blocks = (mail.blocks || []) as Block[];
  const hasNews = (r: Recipient) =>
    blocks.some(
      (b) =>
        (b.type === 'news' && b.items?.some((i) => i.title && (!i.only || (i.only === 'horeca') === (r.ctx?.partner?.universe === 'Horeca')))) ||
        b.type === 'route' ||
        b.type === 'agenda',
    );
  let final = recipients;
  if (kind === 'maandmail' && blocks.some((b) => b.type === 'todos')) {
    final = recipients.filter((r) => {
      const todo = (r.ctx?.todos || []).some((t: any) => !t.ok);
      if (!todo && !hasNews(r)) {
        skipped.push({ name: r.name, email: r.email, reason: 'pagina volledig, geen nieuws' });
        return false;
      }
      return true;
    });
  }
  return { recipients: final, skipped };
};

const sharedContent = async (strapi: Core.Strapi, mail: any) => {
  const blocks = (mail.blocks || []) as Block[];
  const routeIds = blocks.filter((b) => b.type === 'route').map((b: any) => b.documentId).filter(Boolean);
  const partnerIds = blocks.filter((b) => b.type === 'partner').map((b: any) => b.documentId).filter(Boolean);
  const routes = routeIds.length
    ? await strapi.db.query(ROUTE).findMany({
        where: { documentId: { $in: routeIds }, publishedAt: { $notNull: true } },
        select: ['documentId', 'title', 'slug', 'excerpt', 'knooppunten'],
        populate: { theme: { select: ['slug', 'title'] }, cover_image: { select: ['url'] }, route_start_locations: true },
      })
    : [];
  const partners = partnerIds.length
    ? await strapi.db.query(PARTNER).findMany({
        where: { documentId: { $in: partnerIds }, publishedAt: { $notNull: true }, locale: 'nl' },
        select: ['documentId', 'name', 'slug', 'universe'],
      })
    : [];
  return {
    routes: new Map((routes as any[]).map((r) => [r.documentId, r])),
    partners: new Map((partners as any[]).map((p) => [p.documentId, p])),
  };
};

const needsStats = (mail: any) => ((mail.blocks || []) as Block[]).some((b) => b.type === 'stats');

const withStats = async (mail: any, r: Recipient) => {
  if (!needsStats(mail) || r.targetType !== 'partner') return r;
  const stats = await fetchPartnerStats(r.targetId, r.ctx?.firstRun ? String(r.ctx.firstRun).slice(0, 10) : null);
  // Enkel de vorige (volledige) maand tonen.
  const prev = new Date();
  prev.setUTCDate(1);
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const month = prev.toISOString().slice(0, 7);
  const months = (stats as any).months?.filter((m: any) => m.month === month) || [];
  return { ...r, ctx: { ...r.ctx, stats: { ...stats, months } } };
};

// ---------- CRUD ----------

const toMail = (m: any) => ({
  id: m.id,
  name: m.name,
  kind: m.kind,
  status: m.status,
  subject: m.subject,
  sender: m.sender,
  blocks: m.blocks || [],
  audience: m.audience || {},
  utmCampaign: m.utm_campaign,
  scheduledAt: m.scheduled_at,
  startedAt: m.started_at,
  sentAt: m.sent_at,
  testSentAt: m.test_sent_at,
  testOk: Boolean(m.test_hash && m.test_hash === mailHash(m)),
  stats: m.stats || null,
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});

export const listMails = async (strapi: Core.Strapi) => {
  const rows = await strapi.db.query(MAIL).findMany({ orderBy: { createdAt: 'desc' }, limit: 200 });
  const settings = await getCrmSettings(strapi);
  return { mailEnabled: settings.mailEnabled, mails: rows.map(toMail) };
};

export const getMail = async (strapi: Core.Strapi, id: number) => {
  const m = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!m) throw new Error('Mail niet gevonden');
  return toMail(m);
};

const KINDS: Kind[] = ['losse', 'maandmail', 'nieuwsbrief'];

export const saveMail = async (strapi: Core.Strapi, id: number | null, body: any) => {
  const current = id ? await strapi.db.query(MAIL).findOne({ where: { id } }) : null;
  if (current && !['concept', 'gepland', 'gestopt'].includes(current.status)) throw new Error('Deze mail is al verstuurd en kan niet meer gewijzigd worden');
  const settings = await getCrmSettings(strapi);
  const kind: Kind = KINDS.includes(body.kind) ? body.kind : current?.kind || 'losse';
  const sender = String(body.sender ?? current?.sender ?? (kind === 'nieuwsbrief' ? settings.senders.newsletter : settings.senders.partners)).trim();
  if (!/@routezoeker\.com>?\s*$/i.test(sender)) throw new Error('De afzender moet een adres @routezoeker.com zijn (SPF, DKIM, DMARC)');
  const data: any = {
    name: String(body.name ?? current?.name ?? '').trim() || 'Nieuwe mail',
    kind,
    subject: String(body.subject ?? current?.subject ?? '').slice(0, 250),
    sender,
    blocks: Array.isArray(body.blocks) ? body.blocks.slice(0, 40) : current?.blocks || [],
    audience: body.audience ?? current?.audience ?? {},
    utm_campaign: slugify(String(body.utmCampaign ?? current?.utm_campaign ?? body.name ?? 'crm')),
  };
  if (current?.status === 'gepland') data.status = 'concept';
  const saved = current ? await strapi.db.query(MAIL).update({ where: { id: current.id }, data }) : await strapi.db.query(MAIL).create({ data: { ...data, status: 'concept' } });
  return toMail(saved);
};

export const deleteMail = async (strapi: Core.Strapi, id: number) => {
  const m = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!m) return { ok: true };
  if (!['concept', 'gestopt'].includes(m.status) || m.sent_at) throw new Error('Enkel concepten kunnen verwijderd worden');
  await strapi.db.query(RECIPIENT).deleteMany({ where: { mail_id: id } });
  await strapi.db.query(MAIL).delete({ where: { id } });
  return { ok: true };
};

export const duplicateMail = async (strapi: Core.Strapi, id: number) => {
  const m = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!m) throw new Error('Mail niet gevonden');
  return saveMail(strapi, null, { name: `${m.name} (kopie)`, kind: m.kind, subject: m.subject, sender: m.sender, blocks: m.blocks, audience: m.audience });
};

// ---------- droogloop, voorbeeld, test ----------

export const dryRun = async (strapi: Core.Strapi, id: number) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  const { recipients, skipped } = await resolveRecipients(strapi, mail);
  const reasons: Record<string, number> = {};
  skipped.forEach((s) => (reasons[s.reason] = (reasons[s.reason] || 0) + 1));
  return {
    count: recipients.length,
    skippedCount: skipped.length,
    reasons,
    recipients: recipients.slice(0, 300).map((r) => ({
      name: r.name,
      email: r.email,
      type: r.targetType,
      id: r.targetId,
      todo: r.ctx?.todos ? r.ctx.todos.filter((t: any) => !t.ok).length : null,
    })),
    skipped: skipped.slice(0, 300),
  };
};

export const preview = async (strapi: Core.Strapi, id: number, index = 0) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  const { recipients } = await resolveRecipients(strapi, mail);
  const sample: Recipient = recipients[Math.min(Math.max(0, index), recipients.length - 1)] || {
    email: 'voorbeeld@routezoeker.com',
    name: 'Voorbeeld',
    targetType: 'adres',
    targetId: 'voorbeeld',
    ctx: {},
  };
  const shared = await sharedContent(strapi, mail);
  const r = await withStats(mail, sample);
  const out = await renderForRecipient(strapi, mail, r, null, shared);
  return { subject: out.subject, html: out.html, recipient: { name: r.name, email: r.email }, index, total: recipients.length };
};

const sendRaw = async (strapi: Core.Strapi, mail: any, to: string, out: { subject: string; html: string; text: string }, unsubscribe?: string) => {
  const settings = await getCrmSettings(strapi);
  await strapi.plugin('email').service('email').send({
    to,
    from: mail.sender || settings.senders.partners,
    replyTo: settings.replyTo || 'info@routezoeker.com',
    subject: out.subject,
    text: out.text,
    html: out.html,
    headers: unsubscribe
      ? { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      : undefined,
  });
};

/** Testmail: tot 3 echte ontvangers als voorbeeld, maar naar jezelf. Zet de test-handtekening. */
export const sendTest = async (strapi: Core.Strapi, id: number, adminEmail?: string) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  if (!mail.subject) throw new Error('Geef de mail eerst een onderwerp');
  const settings = await getCrmSettings(strapi);
  const to = settings.testEmail || adminEmail;
  if (!to) throw new Error('Geen testadres (CRM > Instellingen) en geen e-mail bij je account');
  const { recipients } = await resolveRecipients(strapi, mail);
  const shared = await sharedContent(strapi, mail);
  const samples = recipients.slice(0, 3);
  if (!samples.length) samples.push({ email: to, name: 'Voorbeeld', targetType: 'adres', targetId: 'voorbeeld', ctx: {} });
  for (const s of samples) {
    const r = await withStats(mail, s);
    const out = await renderForRecipient(strapi, mail, r, null, shared);
    await sendRaw(strapi, mail, to, { ...out, subject: `[TEST] ${out.subject}${samples.length > 1 ? ` (als ${r.name})` : ''}` });
  }
  await strapi.db.query(MAIL).update({ where: { id }, data: { test_hash: mailHash(mail), test_sent_at: new Date().toISOString() } });
  return { to, count: samples.length };
};

// ---------- versturen ----------

const running = new Set<number>();

const appendLog = (log: string | null, line: string) =>
  [log, `${new Date().toISOString().slice(0, 16).replace('T', ' ')} ${line}`].filter(Boolean).join('\n').slice(-20000);

const prospectsMailedToday = async (strapi: Core.Strapi) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return strapi.db.query(PROSPECT).count({ where: { last_mailed_at: { $gte: start.toISOString() } } });
};

/** Versturen (nu of gepland). Enkel na een testmail van precies deze versie. */
export const startSend = async (strapi: Core.Strapi, id: number, body: any = {}) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  if (!['concept', 'gepland', 'gestopt'].includes(mail.status)) throw new Error(`Deze mail is ${mail.status}`);
  if (mail.test_hash !== mailHash(mail)) throw new Error('Stuur eerst een testmail van deze versie naar jezelf');
  const settings = await getCrmSettings(strapi);
  if (!settings.mailEnabled) throw new Error('Mails versturen staat uit (CRM > Instellingen)');
  if (body.scheduledAt) {
    const at = new Date(body.scheduledAt);
    if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() - 60000) throw new Error('Kies een moment in de toekomst');
    await strapi.db.query(MAIL).update({ where: { id }, data: { status: 'gepland', scheduled_at: at.toISOString(), log: appendLog(mail.log, `Gepland op ${at.toISOString()}`) } });
    return { scheduled: at.toISOString() };
  }
  const { recipients, skipped } = await resolveRecipients(strapi, mail);
  if (!recipients.length) throw new Error('Geen ontvangers over na de controles');
  if (recipients.length > settings.limits.perRun) throw new Error(`${recipients.length} ontvangers: meer dan de limiet van ${settings.limits.perRun} per keer (Instellingen)`);
  const prospects = recipients.filter((r) => r.targetType === 'prospect').length;
  if (prospects) {
    const room = Math.max(0, settings.limits.prospectsPerDay - (await prospectsMailedToday(strapi)));
    if (prospects > room) throw new Error(`${prospects} prospects, maar vandaag zijn er nog maar ${room} toegelaten`);
  }
  // Ontvangers vastleggen (status wacht), daarna op de achtergrond versturen.
  if (mail.status === 'gestopt') await strapi.db.query(RECIPIENT).deleteMany({ where: { mail_id: id, status: 'wacht' } });
  const done = new Set(
    (await strapi.db.query(RECIPIENT).findMany({ where: { mail_id: id, status: 'verstuurd' }, select: ['email'] })).map((r: any) => r.email),
  );
  for (const r of recipients) {
    if (done.has(r.email)) continue;
    await strapi.db.query(RECIPIENT).create({
      data: {
        mail_id: id,
        email: r.email,
        name: r.name.slice(0, 250),
        target_type: r.targetType,
        target_id: r.targetId,
        token: crypto.randomBytes(16).toString('base64url'),
        status: 'wacht',
        open_count: 0,
        click_count: 0,
      },
    });
  }
  await strapi.db.query(MAIL).update({
    where: { id },
    data: {
      status: 'bezig',
      started_at: mail.started_at || new Date().toISOString(),
      stats: { ...(mail.stats || {}), skipped: skipped.length },
      log: appendLog(mail.log, `Versturen gestart: ${recipients.length} ontvangers, ${skipped.length} overgeslagen`),
    },
  });
  void runQueue(strapi, id);
  return { queued: recipients.length - done.size, skipped: skipped.length, seconds: recipients.length * settings.limits.secondsBetween };
};

export const stopSend = async (strapi: Core.Strapi, id: number) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  if (!['bezig', 'gepland'].includes(mail.status)) return toMail(mail);
  const updated = await strapi.db.query(MAIL).update({ where: { id }, data: { status: 'gestopt', log: appendLog(mail.log, 'Gestopt') } });
  return toMail(updated);
};

const PERMANENT = /\b5\d\d\b|user unknown|does not exist|no such user|mailbox unavailable|invalid recipient/i;

const runQueue = async (strapi: Core.Strapi, id: number) => {
  if (running.has(id)) return;
  running.add(id);
  try {
    let mail = await strapi.db.query(MAIL).findOne({ where: { id } });
    const shared = await sharedContent(strapi, mail);
    const settings0 = await getCrmSettings(strapi);
    const { recipients } = await resolveRecipients(strapi, mail);
    const ctxByEmail = new Map(recipients.map((r) => [r.email, r]));
    const suppressed = await suppressedSet(strapi);
    for (;;) {
      mail = await strapi.db.query(MAIL).findOne({ where: { id } });
      const settings = await getCrmSettings(strapi);
      if (!mail || mail.status !== 'bezig') break;
      if (!settings.mailEnabled) {
        await strapi.db.query(MAIL).update({ where: { id }, data: { status: 'gestopt', log: appendLog(mail.log, 'Gestopt door de noodstop') } });
        break;
      }
      const next = await strapi.db.query(RECIPIENT).findOne({ where: { mail_id: id, status: 'wacht' }, orderBy: { id: 'asc' } });
      if (!next) {
        await finish(strapi, id);
        break;
      }
      const base = ctxByEmail.get(next.email);
      if (!base || isSuppressed(suppressed, next.email, scopeFor(mail.kind, next.target_type))) {
        await strapi.db.query(RECIPIENT).update({ where: { id: next.id }, data: { status: 'overgeslagen', reason: base ? 'afgemeld' : 'niet meer in de doelgroep' } });
        continue;
      }
      try {
        const r = await withStats(mail, base);
        const out = await renderForRecipient(strapi, mail, r, next.token, shared);
        await sendRaw(strapi, mail, next.email, out, unsubscribeLink(next.token));
        const now = new Date().toISOString();
        await strapi.db.query(RECIPIENT).update({ where: { id: next.id }, data: { status: 'verstuurd', sent_at: now } });
        if (next.target_type === 'prospect') {
          const p = await strapi.db.query(PROSPECT).findOne({ where: { documentId: next.target_id }, select: ['id', 'mail_count', 'stage'] });
          if (p) {
            await strapi.db.query(PROSPECT).update({
              where: { id: p.id },
              data: { last_mailed_at: now, mail_count: (p.mail_count || 0) + 1, last_mail_result: `CRM-mail "${mail.subject}" verstuurd ${now.slice(0, 16).replace('T', ' ')}` },
            });
          }
        }
        if (next.target_type === 'partner' || next.target_type === 'prospect') {
          await logNote(strapi, next.target_type, next.target_id, 'mail', `Mail "${out.subject}" verstuurd`).catch(() => {});
        }
      } catch (error: any) {
        const message = String(error?.message || error).slice(0, 250);
        await strapi.db.query(RECIPIENT).update({ where: { id: next.id }, data: { status: 'mislukt', reason: message } });
        if (PERMANENT.test(message)) {
          await addSuppression(strapi, { email: next.email, reason: 'bounce', scope: 'alles', name: next.name, note: message.slice(0, 200) });
        }
        strapi.log.warn(`[crm-mail ${id}] ${next.email}: ${message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, (settings.limits.secondsBetween || settings0.limits.secondsBetween) * 1000));
    }
  } catch (error: any) {
    strapi.log.error(`[crm-mail ${id}] ${error?.message}`);
  } finally {
    running.delete(id);
  }
};

const finish = async (strapi: Core.Strapi, id: number) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  const [sent, failed, skipped] = await Promise.all(
    ['verstuurd', 'mislukt', 'overgeslagen'].map((status) => strapi.db.query(RECIPIENT).count({ where: { mail_id: id, status } })),
  );
  await strapi.db.query(MAIL).update({
    where: { id },
    data: {
      status: 'verstuurd',
      sent_at: new Date().toISOString(),
      stats: { ...(mail?.stats || {}), sent, failed, skippedAtSend: skipped },
      log: appendLog(mail?.log, `Klaar: ${sent} verstuurd, ${failed} mislukt`),
    },
  });
};

/** Elke 5 minuten: geplande mails versturen en onderbroken verzendingen hervatten. */
export const startScheduler = (strapi: Core.Strapi) => {
  const tick = async () => {
    try {
      const settings = await getCrmSettings(strapi);
      const busy = await strapi.db.query(MAIL).findMany({ where: { status: 'bezig' }, select: ['id'] });
      busy.forEach((m: any) => void runQueue(strapi, m.id));
      if (!settings.mailEnabled) return;
      const due = await strapi.db.query(MAIL).findMany({ where: { status: 'gepland', scheduled_at: { $lte: new Date().toISOString() } }, select: ['id'] });
      for (const m of due as any[]) {
        try {
          await startSend(strapi, m.id);
        } catch (error: any) {
          const row = await strapi.db.query(MAIL).findOne({ where: { id: m.id } });
          await strapi.db.query(MAIL).update({ where: { id: m.id }, data: { status: 'gestopt', log: appendLog(row?.log, `Gepland versturen mislukt: ${error?.message}`) } });
        }
      }
    } catch (error: any) {
      strapi.log.warn(`[crm-mail] planner: ${error?.message}`);
    }
  };
  setTimeout(tick, 30_000).unref?.();
  setInterval(tick, 5 * 60_000).unref?.();
};

// ---------- resultaten ----------

export const getResult = async (strapi: Core.Strapi, id: number) => {
  const mail = await strapi.db.query(MAIL).findOne({ where: { id } });
  if (!mail) throw new Error('Mail niet gevonden');
  const rows = await strapi.db.query(RECIPIENT).findMany({ where: { mail_id: id }, orderBy: { id: 'asc' }, limit: 20000 });
  const sent = rows.filter((r: any) => r.status === 'verstuurd');
  const opened = sent.filter((r: any) => r.open_count > 0 || r.click_count > 0);
  const clicked = sent.filter((r: any) => r.click_count > 0);
  const links: Record<string, number> = {};
  for (const r of clicked as any[]) {
    const seen = new Set<string>();
    for (const c of r.clicks || []) {
      const key = c.label || c.url;
      if (seen.has(key)) continue;
      seen.add(key);
      links[key] = (links[key] || 0) + 1;
    }
  }
  return {
    mail: toMail(mail),
    log: mail.log || '',
    counts: {
      total: rows.length,
      sent: sent.length,
      waiting: rows.filter((r: any) => r.status === 'wacht').length,
      failed: rows.filter((r: any) => r.status === 'mislukt').length,
      skipped: rows.filter((r: any) => r.status === 'overgeslagen').length + Number(mail.stats?.skipped || 0),
      opened: opened.length,
      clicked: clicked.length,
      unsubscribed: rows.filter((r: any) => r.unsubscribed_at).length,
    },
    links: Object.entries(links)
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ label, count })),
    recipients: rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      type: r.target_type,
      targetId: r.target_id,
      status: r.status,
      reason: r.reason,
      sentAt: r.sent_at,
      opens: r.open_count || 0,
      clicks: [...new Set((r.clicks || []).map((c: any) => c.label))],
      firstClick: r.first_click_at,
      unsubscribed: Boolean(r.unsubscribed_at),
    })),
  };
};

/** Mails en reacties van één partner of prospect (voor de detailpagina's). */
export const mailsFor = async (strapi: Core.Strapi, targetType: TargetType, targetId: string) => {
  const rows = await strapi.db.query(RECIPIENT).findMany({ where: { target_type: targetType, target_id: targetId }, orderBy: { id: 'desc' }, limit: 50 });
  if (!rows.length) return [];
  const mails = await strapi.db.query(MAIL).findMany({ where: { id: { $in: [...new Set(rows.map((r: any) => r.mail_id))] } }, select: ['id', 'subject', 'name'] });
  const byId = new Map((mails as any[]).map((m) => [m.id, m]));
  return rows.map((r: any) => ({
    id: r.id,
    mailId: r.mail_id,
    subject: fill(byId.get(r.mail_id)?.subject || byId.get(r.mail_id)?.name || 'Mail', { naam: r.name, zaak: r.name, gemeente: '', email: r.email }),
    sentAt: r.sent_at,
    status: r.status,
    opens: r.open_count || 0,
    clicks: [...new Set((r.clicks || []).map((c: any) => c.label))],
  }));
};

/** Reactie per prospect (laatste mail): voor de kaartjes op het bord. */
export const reactionsFor = async (strapi: Core.Strapi, targetIds: string[]) => {
  if (!targetIds.length) return new Map<string, { opened: number; clicked: string[] }>();
  const rows = await strapi.db.query(RECIPIENT).findMany({
    where: { target_type: 'prospect', target_id: { $in: targetIds }, status: 'verstuurd' },
    select: ['target_id', 'open_count', 'clicks'],
  });
  const map = new Map<string, { opened: number; clicked: string[] }>();
  for (const r of rows as any[]) {
    const cur = map.get(r.target_id) || { opened: 0, clicked: [] };
    cur.opened += r.open_count || 0;
    for (const c of r.clicks || []) if (c.label && !cur.clicked.includes(c.label)) cur.clicked.push(c.label);
    map.set(r.target_id, cur);
  }
  return map;
};

// ---------- tracking (publiek) ----------

const findRecipient = (strapi: Core.Strapi, token: string) =>
  token && token.length >= 16 && token.length <= 40 ? strapi.db.query(RECIPIENT).findOne({ where: { token } }) : Promise.resolve(null);

export const recordOpen = async (strapi: Core.Strapi, token: string) => {
  const r = await findRecipient(strapi, token);
  if (!r) return;
  await strapi.db.query(RECIPIENT).update({
    where: { id: r.id },
    data: { open_count: (r.open_count || 0) + 1, first_open_at: r.first_open_at || new Date().toISOString() },
  });
};

export const recordClick = async (strapi: Core.Strapi, token: string, u: string, s: string, label: string) => {
  const url = verifyClick(token, u, s);
  if (!url) return null;
  const r = await findRecipient(strapi, token);
  if (r) {
    const clicks = Array.isArray(r.clicks) ? r.clicks.slice(-100) : [];
    clicks.push({ label: String(label || '').slice(0, 60) || url, url: url.slice(0, 500), at: new Date().toISOString() });
    await strapi.db.query(RECIPIENT).update({
      where: { id: r.id },
      data: { click_count: (r.click_count || 0) + 1, first_click_at: r.first_click_at || new Date().toISOString(), clicks },
    });
  }
  return url;
};

export const addSuppression = async (strapi: Core.Strapi, input: { email: string; reason: string; scope: Scope; name?: string; note?: string }) => {
  const email = cleanEmail(input.email);
  if (!isEmail(email)) throw new Error('Ongeldig e-mailadres');
  const existing = await strapi.db.query(SUPPRESSION).findOne({ where: { email, scope: input.scope } });
  if (existing) return existing;
  return strapi.db.query(SUPPRESSION).create({
    data: { email, reason: input.reason, scope: input.scope, name: input.name?.slice(0, 250) || null, note: input.note?.slice(0, 250) || null },
  });
};

/** Afmelden via de link of één-klikknop. Geeft terug wat er gebeurde (voor de pagina). */
export const unsubscribeToken = async (strapi: Core.Strapi, token: string, interest?: string) => {
  const r = await findRecipient(strapi, token);
  if (!r) return null;
  const mail = await strapi.db.query(MAIL).findOne({ where: { id: r.mail_id }, select: ['kind'] });
  const now = new Date().toISOString();
  if (r.target_type === 'abonnee' && (interest === 'wandelen' || interest === 'fietsen')) {
    await strapi.db.query(SUBSCRIBER).update({ where: { documentId: r.target_id }, data: { interest } });
    return { type: 'abonnee', email: r.email, interest };
  }
  await strapi.db.query(RECIPIENT).update({ where: { id: r.id }, data: { unsubscribed_at: r.unsubscribed_at || now } });
  const scope = scopeFor((mail?.kind || 'losse') as Kind, r.target_type);
  await addSuppression(strapi, { email: r.email, reason: 'afgemeld', scope, name: r.name });
  if (r.target_type === 'prospect') {
    const p = await strapi.db.query(PROSPECT).findOne({ where: { documentId: r.target_id }, select: ['id'] });
    if (p) await strapi.db.query(PROSPECT).update({ where: { id: p.id }, data: { stage: 'niet_contacteren', unsubscribed_at: now, last_mail_result: `Afgemeld via CRM-mail op ${now.slice(0, 10)}` } });
  }
  if (r.target_type === 'abonnee') {
    const rows = await strapi.db.query(SUBSCRIBER).findMany({ where: { documentId: r.target_id }, select: ['id'] });
    for (const row of rows as any[]) await strapi.db.query(SUBSCRIBER).update({ where: { id: row.id }, data: { status: 'unsubscribed', unsubscribed_at: now } });
  }
  if (r.target_type === 'partner' || r.target_type === 'prospect') {
    await logNote(strapi, r.target_type, r.target_id, 'mail', `Afgemeld voor ${scope === 'partners' ? 'mails aan partners' : 'mails'} via de link in "${r.name}"`).catch(() => {});
  }
  return { type: r.target_type, email: r.email, scope };
};

// ---------- prospectmails uit prospect-mailer.ts meten ----------

export const isAddressSuppressed = async (strapi: Core.Strapi, email: string, scope: Scope) =>
  isSuppressed(await suppressedSet(strapi), email, scope);

/**
 * Prospectmail (eerste of opvolgmail) meten: één CRM-mail per dag en soort,
 * een ontvanger met token, en de HTML met getrackte links en open-pixel.
 */
export const trackProspectMail = async (strapi: Core.Strapi, kind: 'first' | 'followup', prospect: any, subject: string, html: string) => {
  const day = new Date().toISOString().slice(0, 10);
  const name = `Prospectmail · ${kind === 'first' ? 'eerste mail' : 'opvolgmail'} · ${day}`;
  let mail = await strapi.db.query(MAIL).findOne({ where: { name, kind: 'prospect' } });
  if (!mail) {
    mail = await strapi.db.query(MAIL).create({
      data: {
        name,
        kind: 'prospect',
        status: 'verstuurd',
        subject,
        utm_campaign: kind === 'first' ? 'prospect-mail-1' : 'prospect-mail-2',
        audience: { type: 'prospects', documentIds: [] },
        started_at: new Date().toISOString(),
        sent_at: new Date().toISOString(),
      },
    });
  }
  const token = crypto.randomBytes(16).toString('base64url');
  const recipient = await strapi.db.query(RECIPIENT).create({
    data: {
      mail_id: mail.id,
      email: cleanEmail(prospect.email),
      name: String(prospect.name || '').slice(0, 250),
      target_type: 'prospect',
      target_id: prospect.documentId,
      token,
      status: 'wacht',
      open_count: 0,
      click_count: 0,
    },
  });
  const tracked = `${trackLinks(html, token, mail.utm_campaign)}<img src="${openUrl(token)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`;
  const done = async (ok: boolean, reason?: string) =>
    strapi.db.query(RECIPIENT).update({
      where: { id: recipient.id },
      data: ok ? { status: 'verstuurd', sent_at: new Date().toISOString() } : { status: 'mislukt', reason: String(reason || '').slice(0, 250) },
    });
  return { html: tracked, done };
};

// ---------- afmeldingen (admin) ----------

export const listSuppressions = async (strapi: Core.Strapi) => {
  const rows = await strapi.db.query(SUPPRESSION).findMany({ orderBy: { createdAt: 'desc' }, limit: 5000 });
  const prospects = await strapi.db.query(PROSPECT).findMany({
    where: { $or: [{ unsubscribed_at: { $notNull: true } }, { stage: 'niet_contacteren' }] },
    select: ['documentId', 'name', 'email', 'unsubscribed_at', 'last_mail_result'],
    orderBy: { unsubscribed_at: 'desc' },
    limit: 2000,
  });
  const subscribers = await strapi.db.query(SUBSCRIBER).findMany({
    where: { status: 'unsubscribed' },
    select: ['email', 'unsubscribed_at'],
    orderBy: { unsubscribed_at: 'desc' },
    limit: 2000,
  });
  const listed = new Set(rows.map((r: any) => `${r.email}|${r.scope}`));
  const items = [
    ...rows.map((r: any) => ({ id: r.id, email: r.email, name: r.name, reason: r.reason, scope: r.scope, note: r.note, date: r.createdAt, source: 'crm' })),
    ...prospects
      .filter((p: any) => p.email && !listed.has(`${cleanEmail(p.email)}|prospects`))
      .map((p: any) => ({ id: null, email: p.email, name: `Prospect · ${p.name}`, reason: 'afgemeld', scope: 'prospects', note: p.last_mail_result, date: p.unsubscribed_at, source: 'prospect' })),
    ...subscribers
      .filter((s: any) => !listed.has(`${cleanEmail(s.email)}|nieuwsbrief`))
      .map((s: any) => ({ id: null, email: s.email, name: 'Abonnee nieuwsbrief', reason: 'afgemeld', scope: 'nieuwsbrief', note: null, date: s.unsubscribed_at, source: 'nieuwsbrief' })),
  ];
  items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return { items };
};

export const removeSuppression = async (strapi: Core.Strapi, id: number) => {
  const row = await strapi.db.query(SUPPRESSION).findOne({ where: { id } });
  if (!row) return { ok: true };
  // Iemand die zelf afmeldde, zet je niet terug: enkel handmatige blokkades of bounces.
  if (row.reason === 'afgemeld' || row.reason === 'spamklacht') throw new Error('Wie zelf afmeldde of klaagde, kan je niet terugzetten');
  await strapi.db.query(SUPPRESSION).delete({ where: { id } });
  return { ok: true };
};
