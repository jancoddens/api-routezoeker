#!/usr/bin/env node

'use strict';

/**
 * Trainingsschema's (content type "Trainingsschema") vullen met de standaard-
 * schema's uit scripts/data/training-plans.json (dezelfde als de ingebouwde
 * schema's van de front).
 *
 * Bestaande schema's (zelfde slug) worden NIET overschreven, tenzij met
 * --force: dan worden hun velden en weken vervangen door die uit het bestand.
 *
 * Gebruik (op de server, in de map van de API):
 *   node scripts/import-training-plans.js --dry-run
 *   node scripts/import-training-plans.js
 *   node scripts/import-training-plans.js --force
 */

const path = require('node:path');
const { compileStrapi, createStrapi } = require('@strapi/strapi');

const UID = 'api::training-plan.training-plan';
const plans = require(path.join(__dirname, 'data', 'training-plans.json'));

const log = (...parts) => console.log(`[training-plans] ${parts.join(' ')}`);

async function main() {
  const args = new Set(process.argv.slice(2).filter((arg) => arg !== '--'));
  const dryRun = args.has('--dry-run');
  const force = args.has('--force');

  const appContext = await compileStrapi();
  const strapi = createStrapi(appContext);
  await strapi.load();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  try {
    for (const plan of plans) {
      const data = {
        ...plan,
        weeks: plan.weeks.map((week) => ({
          note: week.note || null,
          rest: Boolean(week.rest),
          sessions: week.sessions.map((session) => ({ day: session.day, kind: session.kind, km: session.km })),
        })),
      };
      const existing = await strapi.documents(UID).findFirst({ filters: { slug: plan.slug } });
      if (existing && !force) {
        skipped += 1;
        log('bestaat al, overgeslagen:', plan.slug);
        continue;
      }
      if (dryRun) {
        log(existing ? 'zou vervangen:' : 'zou aanmaken:', plan.slug, `(${plan.weeks.length} weken)`);
        continue;
      }
      if (existing) {
        await strapi.documents(UID).update({ documentId: existing.documentId, data, status: 'published' });
        updated += 1;
        log('vervangen:', plan.slug);
      } else {
        await strapi.documents(UID).create({ data, status: 'published' });
        created += 1;
        log('aangemaakt:', plan.slug);
      }
    }
    log(`klaar: ${created} aangemaakt, ${updated} vervangen, ${skipped} overgeslagen${dryRun ? ' (dry-run)' : ''}`);
  } finally {
    await strapi.destroy().catch(() => {});
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
