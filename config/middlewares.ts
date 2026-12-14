import type { Core } from '@strapi/strapi';

const config: Core.Config.Middlewares = [
  'strapi::logger',
  'strapi::errors',
  'strapi::security',
  'strapi::cors',
  'strapi::poweredBy',
  'strapi::query',
  'strapi::body',
  'global::block-test-emails',
  'global::noindex-downloads',
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];

export default config;
