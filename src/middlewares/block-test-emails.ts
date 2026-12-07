import type { Core } from '@strapi/strapi';

// Securityscanners (bv. met testing@example.com) maakten accounts aan en
// vroegen resetmails aan, die dan terugkaatsten naar info@routezoeker.com.
// Deze middleware weigert registraties en negeert resetaanvragen voor
// e-mailadressen op test- of wegwerpdomeinen. Geldt ook voor wie Strapi
// rechtstreeks aanspreekt (api.routezoeker.com), niet alleen via de front.

const BLOCKED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'mailinator.com',
]);

const isBlockedEmail = (value: unknown): boolean => {
  const domain = String(value ?? '').trim().toLowerCase().split('@')[1] || '';
  return BLOCKED_EMAIL_DOMAINS.has(domain) || domain.endsWith('.example') || domain.endsWith('.test');
};

export default (_config: unknown, { strapi }: { strapi: Core.Strapi }) => {
  return async (ctx: any, next: () => Promise<void>) => {
    if (ctx.method !== 'POST') return next();

    const path: string = ctx.path || '';
    const isRegister = path === '/api/auth/local/register';
    const isForgot = path === '/api/auth/forgot-password';
    if (!isRegister && !isForgot) return next();

    const email = ctx.request.body?.email;
    if (!isBlockedEmail(email)) return next();

    strapi.log.info(`[block-test-emails] ${path} geblokkeerd voor ${String(email)}`);

    if (isForgot) {
      // Zelfde antwoord als Strapi bij een onbekend adres.
      ctx.status = 200;
      ctx.body = { ok: true };
      return;
    }

    ctx.status = 400;
    ctx.body = {
      data: null,
      error: {
        status: 400,
        name: 'ValidationError',
        message: 'Gebruik een geldig e-mailadres.',
      },
    };
  };
};
