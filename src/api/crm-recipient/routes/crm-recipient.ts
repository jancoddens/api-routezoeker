// Publieke tracking- en afmeldlinks in CRM-mails (zie src/utils/crm-mailer.ts):
//   GET  /api/m/o/:token        open (1x1-gif)
//   GET  /api/m/c/:token?u=…&s=… klik, stuurt door naar de (ondertekende) link
//   GET  /api/m/u/:token        afmeldpagina met knop
//   POST /api/m/u/:token        afmelden (ook één-klik via List-Unsubscribe-Post)
export default {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/m/o/:token', handler: 'crm-recipient.open', config: { auth: false } },
    { method: 'GET', path: '/m/c/:token', handler: 'crm-recipient.click', config: { auth: false } },
    { method: 'GET', path: '/m/u/:token', handler: 'crm-recipient.unsubscribePage', config: { auth: false } },
    { method: 'POST', path: '/m/u/:token', handler: 'crm-recipient.unsubscribe', config: { auth: false } },
  ],
};
