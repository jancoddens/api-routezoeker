import type { Core } from '@strapi/strapi';

// Instellingen van het CRM (menu CRM > Instellingen), bewaard in de core store.

export const PAGE_CHECKS = ['photos', 'description', 'period', 'website', 'price', 'facilities', 'contact'] as const;
export type PageCheck = (typeof PAGE_CHECKS)[number];

export const DEFAULT_CRM_SETTINGS = {
  // Noodstop: uit = er vertrekt geen enkele CRM-mail (testmails naar jezelf wel).
  mailEnabled: true,
  senders: {
    partners: 'Jan van Routezoeker <info@routezoeker.com>',
    newsletter: 'Routezoeker <nieuws@routezoeker.com>',
  },
  replyTo: 'info@routezoeker.com',
  testEmail: '',
  limits: {
    prospectsPerDay: 25,
    perRun: 250,
    secondsBetween: 3,
  },
  checks: {
    photos: true,
    description: true,
    period: true,
    website: true,
    price: true,
    facilities: true,
    contact: true,
  } as Record<PageCheck, boolean>,
  minPhotos: 5,
  minDescription: 400,
  prospectFollowUpDays: 10,
};

export type CrmSettings = typeof DEFAULT_CRM_SETTINGS;

const store = (strapi: Core.Strapi) => strapi.store({ type: 'core', name: 'crm' });

export const getCrmSettings = async (strapi: Core.Strapi): Promise<CrmSettings> => {
  const saved = ((await store(strapi).get({ key: 'settings' })) as Partial<CrmSettings> | null) || {};
  return {
    ...DEFAULT_CRM_SETTINGS,
    ...saved,
    senders: { ...DEFAULT_CRM_SETTINGS.senders, ...(saved.senders || {}) },
    limits: { ...DEFAULT_CRM_SETTINGS.limits, ...(saved.limits || {}) },
    checks: { ...DEFAULT_CRM_SETTINGS.checks, ...(saved.checks || {}) },
  };
};

const ROUTEZOEKER_ADDRESS = /<?[^<>\s@]+@routezoeker\.com>?\s*$/i;
const int = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export const saveCrmSettings = async (strapi: Core.Strapi, body: any) => {
  const current = await getCrmSettings(strapi);
  const next: CrmSettings = { ...current };
  if (typeof body.mailEnabled === 'boolean') next.mailEnabled = body.mailEnabled;
  if (body.senders) {
    for (const key of ['partners', 'newsletter'] as const) {
      const value = String(body.senders[key] ?? current.senders[key]).trim();
      // Enkel @routezoeker.com: dan kloppen SPF, DKIM en DMARC.
      if (!ROUTEZOEKER_ADDRESS.test(value)) throw new Error(`Afzender moet een adres @routezoeker.com zijn (${value})`);
      next.senders = { ...next.senders, [key]: value };
    }
  }
  if (body.replyTo !== undefined) next.replyTo = String(body.replyTo).trim();
  if (body.testEmail !== undefined) next.testEmail = String(body.testEmail).trim();
  if (body.limits) {
    next.limits = {
      prospectsPerDay: int(body.limits.prospectsPerDay, 0, 200, current.limits.prospectsPerDay),
      perRun: int(body.limits.perRun, 1, 2000, current.limits.perRun),
      secondsBetween: int(body.limits.secondsBetween, 1, 60, current.limits.secondsBetween),
    };
  }
  if (body.checks) {
    next.checks = { ...current.checks };
    for (const key of Object.keys(current.checks) as PageCheck[]) {
      if (typeof body.checks[key] === 'boolean') next.checks[key] = body.checks[key];
    }
  }
  if (body.minPhotos !== undefined) next.minPhotos = int(body.minPhotos, 1, 30, current.minPhotos);
  if (body.minDescription !== undefined) next.minDescription = int(body.minDescription, 50, 5000, current.minDescription);
  if (body.prospectFollowUpDays !== undefined) next.prospectFollowUpDays = int(body.prospectFollowUpDays, 1, 90, current.prospectFollowUpDays);
  await store(strapi).set({ key: 'settings', value: next });
  return next;
};
