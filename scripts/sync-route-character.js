#!/usr/bin/env node

'use strict';

/**
 * Kenmerken per route (inspanning, hoogte, ondergrond, labels) vooraf
 * berekenen en bewaren in Strapi (content type "Route kenmerken"). De
 * routepagina toont ze dan meteen, zonder te wachten op OpenStreetMap.
 *
 * Er is maar één berekening: dit script vraagt ze op bij de site
 * (/api/route-character, src/lib/route-character.ts in de front) en bewaart
 * het resultaat. Lukt OpenStreetMap niet (overbelast), dan wordt toch al de
 * beperkte versie bewaard (inspanning, hoogte, labels; zonder ondergrond),
 * zonder computed_at: een volgende run probeert die route dan opnieuw voor de
 * volledige versie.
 *
 * Gebruik (op de server, in de map van de API):
 *   node scripts/sync-route-character.js --dry-run     enkel tellen
 *   node scripts/sync-route-character.js               ontbrekende of verouderde routes
 *   node scripts/sync-route-character.js --all         alle routes opnieuw
 *   node scripts/sync-route-character.js --limit 50    hoogstens 50 routes
 *
 * Op de achtergrond (duurt een tijd, terminal mag dicht):
 *   nohup node scripts/sync-route-character.js > route-character.log 2>&1 &
 *   tail -f route-character.log
 *
 * "Verouderd" = ander GPX-bestand dan bij de vorige berekening, of ouder dan
 * --max-age dagen (standaard 180).
 */

const { compileStrapi, createStrapi } = require('@strapi/strapi');

const UID = 'api::route-character.route-character';
const ROUTE_UID = 'api::route.route';
const API_BASE = (process.env.STRAPI_PUBLIC_URL || 'https://api.routezoeker.com').replace(/\/+$/, '');
const BIKE_THEMES = new Set(['fietsen', 'fietsroutes']);

const log = (...parts) => console.log(`[route-character] ${parts.join(' ')}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const parseArgs = () => {
  const args = process.argv.slice(2);
  const options = { dryRun: false, all: false, limit: Infinity, maxAgeDays: 180, site: 'https://www.routezoeker.com', delayMs: 1500 };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--all') options.all = true;
    else if (arg === '--limit') options.limit = Number(args[(i += 1)]) || Infinity;
    else if (arg === '--max-age') options.maxAgeDays = Number(args[(i += 1)]) || 180;
    else if (arg === '--site') options.site = String(args[(i += 1)] || '').replace(/\/+$/, '');
    else if (arg === '--delay') options.delayMs = Number(args[(i += 1)]) || 0;
    else if (arg !== '--') throw new Error(`Onbekend argument: ${arg}`);
  }
  return options;
};

const absoluteUrl = (url) => (!url ? null : /^https?:\/\//.test(url) ? url : `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`);

const withRetry = async (fn) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!/database is locked|SQLITE_BUSY/i.test(String(error?.message || error)) || attempt >= 8) throw error;
      await sleep(250 * attempt);
    }
  }
};

async function fetchCharacter(site, gpxUrl, mode) {
  const url = `${site}/api/route-character?${new URLSearchParams({ gpx: gpxUrl, mode })}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Routezoeker sync-route-character' } });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    const data = await response.json();
    if (!data || !data.effort) return { error: 'geen kenmerken' };
    // Zonder wegen = OpenStreetMap lukte niet: beperkt bewaren, later opnieuw.
    return { data, partial: !data.roads };
  } catch (error) {
    return { error: String(error?.name === 'AbortError' ? 'time-out' : error?.message || error) };
  } finally {
    clearTimeout(timeout);
  }
}

const main = async () => {
  const options = parseArgs();
  const appContext = await compileStrapi();
  const strapi = createStrapi(appContext);
  await strapi.load();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  let noGpx = 0;
  let partial = 0;

  try {
    const rows = await strapi.db.query(ROUTE_UID).findMany({
      where: { publishedAt: { $notNull: true } },
      select: ['id', 'documentId', 'title'],
      populate: {
        theme: { select: ['slug'] },
        route_start_locations: { populate: { gpx_file: true } },
      },
    });
    const existing = await strapi.db.query(UID).findMany({ select: ['id', 'route_document_id', 'gpx_url', 'computed_at'] });
    const byRoute = new Map(existing.map((row) => [row.route_document_id, row]));
    const maxAgeMs = options.maxAgeDays * 24 * 3600 * 1000;

    const seen = new Set();
    let processed = 0;
    for (const row of rows) {
      if (!row.documentId || seen.has(row.documentId)) continue;
      seen.add(row.documentId);

      const startLocation = Array.isArray(row.route_start_locations)
        ? row.route_start_locations.find((loc) => loc?.gpx_file)
        : null;
      const gpxUrl = absoluteUrl(startLocation?.gpx_file?.url);
      if (!gpxUrl) {
        noGpx += 1;
        continue;
      }
      const themeSlug = Array.isArray(row.theme) ? row.theme[0]?.slug : row.theme?.slug;
      const mode = BIKE_THEMES.has(String(themeSlug || '').toLowerCase()) ? 'bike' : 'walk';

      const previous = byRoute.get(row.documentId);
      const fresh =
        previous &&
        previous.gpx_url === gpxUrl &&
        previous.computed_at &&
        Date.now() - new Date(previous.computed_at).getTime() < maxAgeMs;
      if (fresh && !options.all) {
        skipped += 1;
        continue;
      }
      if (processed >= options.limit) break;
      processed += 1;

      if (options.dryRun) {
        previous ? (updated += 1) : (created += 1);
        continue;
      }

      const result = await fetchCharacter(options.site, gpxUrl, mode);
      if (!result.data) {
        failed += 1;
        log(`  overgeslagen: ${row.title}: ${result.error}`);
        await sleep(options.delayMs);
        continue;
      }

      const data = {
        route_document_id: row.documentId,
        route_title: String(row.title || '').slice(0, 255),
        gpx_url: gpxUrl,
        mode,
        effort_score: result.data.effort?.score ?? null,
        data: result.data,
        // Leeg bij een beperkte versie: dan telt de route bij een volgende run als "niet actueel".
        computed_at: result.partial ? null : new Date().toISOString(),
      };
      try {
        if (previous) {
          await withRetry(() => strapi.db.query(UID).update({ where: { id: previous.id }, data }));
          updated += 1;
        } else {
          await withRetry(() => strapi.documents(UID).create({ data }));
          created += 1;
        }
        if (result.partial) partial += 1;
        log(`  ${processed}. ${row.title}: inspanning ${data.effort_score}${result.partial ? ' (beperkt, later opnieuw)' : ''}`);
      } catch (error) {
        failed += 1;
        log(`  mislukt: ${row.title}: ${String(error?.message || error).split('\n')[0].slice(0, 200)}`);
      }
      await sleep(options.delayMs);
    }

    log(
      `${options.dryRun ? 'DROGE TEST – ' : ''}${created} nieuw, ${updated} bijgewerkt, ${skipped} al actueel, ` +
        `${partial} daarvan beperkt (volgende run opnieuw), ${failed} mislukt, ${noGpx} zonder GPX (${seen.size} routes).`,
    );
  } finally {
    await strapi.destroy().catch(() => {});
  }

  process.exit(0);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
