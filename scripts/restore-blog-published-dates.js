#!/usr/bin/env node

'use strict';

// Herstelt de publicatiedatum (publishedAt) van blogposts die opnieuw
// gepubliceerd werden. Strapi v5 zet publishedAt bij elke publish op "nu";
// op 11 december 2026 werden zo 58 posts opnieuw gepubliceerd bij het
// invullen van article_type, waardoor hun oorspronkelijke datum verloren ging.
//
// Bron van de juiste datum, per post (gematcht op slug):
//   1. de oude site (MySQL-tabel Blog): Datum_aangepast, anders Datum --
//      exact dezelfde datum die scripts/import-legacy-blogs.js destijds zette;
//   2. anders (post rechtstreeks in Strapi aangemaakt): createdAt van de post.
//
// Enkel de PUBLISHED-rij wordt aangepast (zelfde aanpak als de import); de
// draft-rij en de inhoud blijven onaangeroerd.
//
// Gebruik (op de server, in de map van de API):
//   node scripts/restore-blog-published-dates.js --config /pad/naar/config.php --dry-run
//   node scripts/restore-blog-published-dates.js --config /pad/naar/config.php
// Opties:
//   --since 2026-12-11T14:15:00Z   enkel posts met publishedAt vanaf dit moment (standaard)
//   --no-legacy                    oude site niet raadplegen, altijd createdAt gebruiken

const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const { compileStrapi, createStrapi } = require('@strapi/strapi');

const execFileAsync = promisify(execFile);
const UID = 'api::blog-post.blog-post';

const parseArgs = () => {
  const args = process.argv.slice(2);
  const options = {
    configPath: process.env.LEGACY_CONFIG || undefined,
    since: '2026-12-11T14:15:00Z',
    dryRun: false,
    useLegacy: true,
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--no-legacy') options.useLegacy = false;
    else if (arg === '--config') options.configPath = args[(i += 1)];
    else if (arg === '--since') options.since = args[(i += 1)];
    else throw new Error(`Onbekend argument: ${arg}`);
  }
  if (options.useLegacy && !options.configPath) {
    throw new Error('Geef --config /pad/naar/config.php van de oude site mee, of gebruik --no-legacy.');
  }
  return options;
};

const parsePhpConfig = async (configPath) => {
  const raw = await fs.readFile(configPath, 'utf8');
  const extract = (name) => raw.match(new RegExp(`\\$${name}\\s*=\\s*'([^']*)'`, 'i'))?.[1] ?? null;
  const config = {
    host: extract('dbhost'),
    user: extract('dbuser'),
    password: extract('dbpass'),
    database: extract('dbname'),
  };
  if (!config.host || !config.user || config.password === null || !config.database) {
    throw new Error(`Kon de databasegegevens niet lezen uit ${configPath}`);
  }
  return config;
};

const slugify = (value) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const toIsoDate = (value) => {
  if (!value) return undefined;
  const parsed = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
};

// slug -> datum van de oude site, berekend zoals de import dat deed.
const fetchLegacyDates = async (config) => {
  const sql =
    "SELECT JSON_OBJECT('Actief', `Actief`, 'URL', `URL`, 'Titel', `Titel`, 'Titel2', `Titel2`, " +
    "'Datum', `Datum`, 'Datum_aangepast', `Datum_aangepast`) FROM `Blog`";
  const { stdout } = await execFileAsync(
    'mysql',
    ['--batch', '--raw', '--skip-column-names', '-h', config.host, '-u', config.user, '-D', config.database, '-e', sql],
    { env: { ...process.env, MYSQL_PWD: config.password }, maxBuffer: 1024 * 1024 * 50 },
  );
  const map = new Map();
  for (const line of stdout.split(/\r?\n/).filter(Boolean)) {
    const row = JSON.parse(line);
    if (String(row.Actief).trim() !== '1') continue;
    const title = (row.Titel || row.Titel2 || '').trim();
    const slug = slugify((row.URL || '').trim() || title);
    const date = toIsoDate(row.Datum_aangepast || row.Datum);
    if (slug && date && !map.has(slug)) map.set(slug, date);
  }
  return map;
};

const run = async () => {
  const options = parseArgs();
  const legacyDates = options.useLegacy
    ? await fetchLegacyDates(await parsePhpConfig(options.configPath))
    : new Map();

  const strapi = createStrapi(await compileStrapi());
  let failure;
  try {
    await strapi.load();

    const rows = await strapi.db.query(UID).findMany({
      where: { publishedAt: { $gte: new Date(options.since) } },
      select: ['id', 'documentId', 'locale', 'slug', 'title', 'publishedAt', 'createdAt'],
      orderBy: { title: 'asc' },
    });

    const plan = rows.map((row) => {
      const legacy = row.slug ? legacyDates.get(row.slug) : undefined;
      const target = legacy || new Date(row.createdAt).toISOString();
      return { ...row, target, source: legacy ? 'oude site' : 'createdAt' };
    });

    for (const item of plan) {
      console.log(
        `${options.dryRun ? '[dry-run] ' : ''}${item.target.slice(0, 10)}  (${item.source.padEnd(9)})  ${item.title}`,
      );
      if (!options.dryRun) {
        await strapi.db.query(UID).update({ where: { id: item.id }, data: { publishedAt: item.target } });
      }
    }

    const fromLegacy = plan.filter((item) => item.source === 'oude site').length;
    console.log(
      `\n${plan.length} posts ${options.dryRun ? 'zouden aangepast worden' : 'aangepast'}: ` +
        `${fromLegacy} met de datum van de oude site, ${plan.length - fromLegacy} met createdAt.`,
    );
  } catch (error) {
    failure = error;
  } finally {
    try {
      await strapi.destroy();
    } catch (error) {
      if (!failure && error?.message !== 'aborted') throw error;
    }
  }
  if (failure) throw failure;
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
