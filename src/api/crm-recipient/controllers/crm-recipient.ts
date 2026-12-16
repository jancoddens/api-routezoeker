/**
 * Publieke links in CRM-mails: open-pixel, klik-doorverwijzing en afmelden.
 * Logica in src/utils/crm-mailer.ts.
 */
import { factories } from '@strapi/strapi';

import { recordClick, recordOpen, unsubscribeToken } from '../../../utils/crm-mailer';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const SITE = () => (process.env.FRONTEND_URL || 'https://www.routezoeker.com').replace(/\/+$/, '');

const page = (title: string, body: string) => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Routezoeker</title>
<style>body{margin:0;background:#f4f5f2;font-family:Arial,Helvetica,sans-serif;color:#1f2a22}main{max-width:460px;margin:60px auto;background:#fff;border-radius:10px;padding:28px;box-shadow:0 1px 3px rgba(0,0,0,.08)}h1{font-size:22px;margin:0 0 10px}p{font-size:15px;line-height:1.5;color:#3c4a40}button{height:44px;padding:0 18px;border:0;border-radius:6px;background:#2f6846;color:#fff;font-size:15px;font-weight:bold;cursor:pointer}button.alt{background:#fff;color:#2f6846;border:1px solid #2f6846;margin-top:8px}a{color:#2f6846}.logo{font-weight:bold;color:#2f6846;font-size:18px;margin-bottom:18px}</style></head>
<body><main><div class="logo">Routezoeker</div>${body}</main></body></html>`;

const escape = (v: string) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export default factories.createCoreController('api::crm-recipient.crm-recipient', ({ strapi }) => ({
  async open(ctx) {
    await recordOpen(strapi, String(ctx.params.token || '').replace(/\.gif$/, '')).catch(() => {});
    ctx.set('Cache-Control', 'no-store, private');
    ctx.type = 'image/gif';
    ctx.body = GIF;
  },

  async click(ctx) {
    const url = await recordClick(strapi, String(ctx.params.token || ''), String(ctx.query.u || ''), String(ctx.query.s || ''), String(ctx.query.l || '')).catch(
      () => null,
    );
    ctx.set('Cache-Control', 'no-store, private');
    // Ongeldige of aangepaste link: naar de homepage, nooit naar een ander adres.
    ctx.redirect(url || SITE());
  },

  async unsubscribePage(ctx) {
    ctx.type = 'text/html';
    ctx.set('Cache-Control', 'no-store');
    ctx.body = page(
      'Afmelden',
      `<h1>Afmelden</h1><p>Wil je deze mails van Routezoeker niet meer ontvangen?</p>
<form method="post"><button type="submit">Ja, meld me af</button></form>
<form method="post"><input type="hidden" name="interest" value="wandelen"><button class="alt" type="submit">Enkel nog wandelnieuws</button></form>
<form method="post"><input type="hidden" name="interest" value="fietsen"><button class="alt" type="submit">Enkel nog fietsnieuws</button></form>
<p style="font-size:13px;color:#6b766e">De laatste twee knoppen gelden enkel voor de nieuwsbrief. <a href="${SITE()}">Naar Routezoeker.com</a></p>`,
    );
  },

  async unsubscribe(ctx) {
    const body: any = ctx.request.body || {};
    const interest = typeof body.interest === 'string' ? body.interest : undefined;
    const result = await unsubscribeToken(strapi, String(ctx.params.token || ''), interest).catch(() => null);
    ctx.set('Cache-Control', 'no-store');
    // Eén-klik vanuit Gmail/Outlook: die verwachten enkel een 200.
    if (body['List-Unsubscribe'] === 'One-Click') {
      ctx.body = { ok: Boolean(result) };
      return;
    }
    ctx.type = 'text/html';
    if (!result) {
      ctx.body = page('Afmelden', `<h1>Link niet gevonden</h1><p>Deze afmeldlink is ongeldig of verlopen. Mail ons gerust op <a href="mailto:info@routezoeker.com">info@routezoeker.com</a>, dan regelen we het.</p>`);
      return;
    }
    if ((result as any).interest) {
      ctx.body = page('Voorkeur bewaard', `<h1>Voorkeur bewaard</h1><p>Je krijgt voortaan enkel nog ${(result as any).interest === 'wandelen' ? 'wandelnieuws' : 'fietsnieuws'}.</p><p><a href="${SITE()}">Naar Routezoeker.com</a></p>`);
      return;
    }
    ctx.body = page(
      'Afgemeld',
      `<h1>Je bent afgemeld</h1><p>We sturen ${escape(result.email)} geen ${result.type === 'abonnee' ? 'nieuwsbrief' : result.type === 'partner' ? 'mails meer over je partnerpagina (proforma\'s en facturen blijven wel komen)' : 'mails'} meer.</p><p><a href="${SITE()}">Naar Routezoeker.com</a></p>`,
    );
  },
}));
