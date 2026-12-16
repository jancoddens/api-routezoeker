#!/usr/bin/env node

'use strict';

/**
 * Maakt het artikel "Wandelroute van het Jaar: alle winnaars" aan
 * (/wandeltips/wandelroute-van-het-jaar), opmaak gids, met het blok
 * winners_table. Bestaat het artikel al (zelfde slug), dan gebeurt er niets,
 * tenzij met --force: dan wordt de inhoud vervangen.
 *
 * Gebruik (op de server, in de map van de API, na de deploy):
 *   node scripts/create-wandelroute-van-het-jaar.js --dry-run
 *   node scripts/create-wandelroute-van-het-jaar.js
 *   node scripts/create-wandelroute-van-het-jaar.js --force
 */

const { compileStrapi, createStrapi } = require('@strapi/strapi');

const UID = 'api::blog-post.blog-post';
const SLUG = 'wandelroute-van-het-jaar';
const CATEGORY_SLUG = 'wandeltips';

const log = (...parts) => console.log(`[wandelroute-van-het-jaar] ${parts.join(' ')}`);

const text = (value, extra = {}) => ({ type: 'text', text: value, ...extra });
const p = (...children) => ({
  type: 'paragraph',
  children: children.map((child) => (typeof child === 'string' ? text(child) : child)),
});
const link = (url, label) => ({ type: 'link', url, children: [text(label)] });
const ul = (items) => ({
  type: 'list',
  format: 'unordered',
  children: items.map((children) => ({
    type: 'list-item',
    children: children.map((child) => (typeof child === 'string' ? text(child) : child)),
  })),
});

const content = [
  {
    __component: 'page-blocks.text-section',
    content: [
      p(
        'Elk jaar kiest een jury de beste nieuwe of vernieuwde wandelroute van de Benelux. De titel ',
        text('Wandelroute van het Jaar', { bold: true }),
        ' wordt uitgereikt op de Fiets en Wandelbeurs in Gent. Hieronder vind je de winnaar van dit jaar, een overzicht van alle winnaars sinds 2017 en de routes die kans maken op de titel van 2027.',
      ),
    ],
  },
  {
    __component: 'page-blocks.cta-box',
    title: 'Winnaar 2026: Een wandeling rondom de Veluwe',
    content: [
      p(
        'Een rondwandeling van bijna 300 kilometer rond de Veluwe, verdeeld over 20 etappes. Je loopt langs beken en watervallen, en door de hoogteverschillen heb je onderweg wijde uitzichten over polders en rivierdalen. De start- en eindpunten van de etappes zijn goed bereikbaar met het openbaar vervoer.',
      ),
      p('De route staat beschreven in de wandelgids van Menno Faber en Ad Snelderwaard.'),
    ],
  },
  {
    __component: 'page-blocks.winners-table',
    title: 'Overzicht: Wandelroute van het Jaar 2017–2026',
    intro:
      'Vier van de tien winnaars lopen (deels) door België. De meeste zijn meerdaagse tochten: je kunt ze in één keer lopen of per etappe.',
    empty_link_label: 'Binnenkort',
    rows: [
      { year: 2026, name: 'Een wandeling rondom de Veluwe', subtitle: 'Rondtocht in 20 etappes', country: 'Nederland', length: 'bijna 300 km' },
      {
        year: 2025,
        name: 'Ieperboog Oost',
        subtitle: 'Wandelnetwerk in de Westhoek, 7 suggestieroutes',
        country: 'België',
        length: '256 km paden',
        link_label: 'Lees het artikel',
        link_url: '/wandeltips/wandelroute-van-het-jaar-2025-ieperboog-oost',
        link2_label: 'Bekijk het netwerk',
        link2_url: '/wandelnetwerken/ieperboog-oost',
      },
      {
        year: 2024,
        name: 'Venntrilogie',
        subtitle: 'Van het Drielandenpunt naar Bütgenbach',
        country: 'België',
        length: '109 km · 6 etappes',
        link_label: 'Bekijk de route',
        link_url: '/wandelroutes/venntrilogie-wandelroute-van-het-jaar-2024',
      },
      { year: 2023, name: 'Stellingenpad', subtitle: 'Nivon-pad door de Stellingwerven (Friesland)', country: 'Nederland', length: '260 km · 15 etappes' },
      { year: 2022, name: 'Hondsrugpad (Hünenweg)', subtitle: 'Door Groningen en Drenthe tot in Duitsland', country: 'Nederland', length: '325 km' },
      { year: 2021, name: 'Lange Afstandswandeling RivierPark Maasvallei', subtitle: 'Langs beide oevers van de Maas', country: 'België / Nederland', length: '137 km' },
      { year: 2020, name: 'Streek-GR Waas- en Reynaertland', subtitle: 'Van Lokeren via Beveren naar Hulst', country: 'België / Nederland', length: '175 km' },
      { year: 2019, name: 'Romeinse Limespad', subtitle: 'Langs de grens van het Romeinse Rijk, Katwijk – Berg en Dal', country: 'Nederland', length: '275 km' },
      { year: 2018, name: 'Een wandeling rondom Zuid-Limburg', subtitle: 'Rondtocht door het Limburgse heuvelland', country: 'Nederland / België', length: null },
      { year: 2017, name: 'Groot-Frieslandpad', subtitle: 'Van Bergen aan Zee tot over de Duitse grens', country: 'Nederland', length: 'ruim 300 km' },
    ],
  },
  {
    __component: 'page-blocks.text-section',
    heading_level: 'h2',
    title: 'Wie wordt Wandelroute van het Jaar 2027?',
    content: [
      p(
        'De jury maakt de winnaar bekend op zaterdag 20 februari 2027 om 10.30 uur, op de Fiets en Wandelbeurs in Gent (SkyLounge). Iedereen is welkom. Deze negen routes staan op de longlist:',
      ),
      ul([
        [text('Streek-GR Vlaamse Ardennen', { bold: true }), ' (België, 170 km): start en einde op de Markt van Oudenaarde'],
        [text('GR de Pays Condroz', { bold: true }), ' (België, 302 km): tussen Luik en Namen'],
        [text('Streek-GR Noorderkempen', { bold: true }), ' (België / Nederland, 172 km)'],
        [text('Oosterscheldepad', { bold: true }), ' (Nederland, 265 km): 16 dagtochten in Zeeland'],
        [text('Dwars door Brabant Pad', { bold: true }), ' (Nederland, 288 km): 17 etappes'],
        [text('Het Wilde Vrouwenpad', { bold: true }), ' (Nederland, 37 km): van Echt naar Roermond via Thorn'],
        [text('Het Ziltepad', { bold: true }), ' (Nederland, 400 km): langs de Waddenkust'],
        [text('Friese Waterlinie Schansenpad', { bold: true }), ' (Nederland, 220 km): 13 etappes'],
        [text('Knopen Lopen Zuid-Limburg', { bold: true }), ' (Nederland): wandelnetwerk van 1.900 km'],
      ]),
    ],
  },
  {
    __component: 'page-blocks.faq',
    title: 'Veelgestelde vragen',
    items: [
      {
        question: 'Wie organiseert de verkiezing Wandelroute van het Jaar?',
        answer: [
          p(
            'Hicle, de organisator van de Fiets en Wandelbeurzen in Nederland en België. De verkiezing bestaat sinds 2010. Tot 2016 had België een aparte Wandeltrofee; daarna zijn beide samengegaan.',
          ),
        ],
      },
      {
        question: 'Welke routes maken kans?',
        answer: [
          p(
            'Nieuwe of ingrijpend vernieuwde routes die minstens voor de helft door België, Nederland of Luxemburg lopen. De jury test de genomineerde routes en let op ondergrond, verkeershinder, landschap, thema, bewegwijzering en de kwaliteit van de route-informatie.',
          ),
        ],
      },
      {
        question: 'Wie zit in de jury?',
        answer: [p('Voor 2027: Gilbert Roels (voorzitter), Ivonne Calis en Judith van Bilsen.')],
      },
      {
        question: 'Wanneer wordt de Wandelroute van het Jaar 2027 bekendgemaakt?',
        answer: [p('Op zaterdag 20 februari 2027 om 10.30 uur, op de Fiets en Wandelbeurs in Gent.')],
      },
    ],
  },
];

async function main() {
  const args = new Set(process.argv.slice(2).filter((arg) => arg !== '--'));
  const dryRun = args.has('--dry-run');
  const force = args.has('--force');

  const appContext = await compileStrapi();
  const strapi = createStrapi(appContext);
  await strapi.load();

  try {
    const category = await strapi
      .documents('api::blog-category.blog-category')
      .findFirst({ filters: { slug: CATEGORY_SLUG }, status: 'published' });
    if (!category) throw new Error(`categorie "${CATEGORY_SLUG}" niet gevonden`);

    // Zelfde auteur als het artikel over de winnaar van 2025.
    const reference = await strapi.documents(UID).findFirst({
      filters: { slug: 'wandelroute-van-het-jaar-2025-ieperboog-oost' },
      populate: ['author'],
    });
    const author = reference?.author || null;

    const data = {
      title: 'Wandelroute van het Jaar: alle winnaars van de laatste 10 jaar',
      slug: SLUG,
      excerpt:
        'Welke route is de beste wandelroute van de Benelux? Alle winnaars van de Wandelroute van het Jaar van 2017 tot 2026, de winnaar van dit jaar en de kanshebbers voor 2027.',
      layout: 'gids',
      article_type: 'gebiedsgids',
      categories: { connect: [category.documentId] },
      ...(author ? { author: { connect: [author.documentId] } } : {}),
      seo: {
        meta_title: 'Wandelroute van het Jaar: alle winnaars (2017–2026) | Routezoeker',
        meta_description:
          'Alle winnaars van de Wandelroute van het Jaar op een rij, van het Groot-Frieslandpad (2017) tot Een wandeling rondom de Veluwe (2026). Plus de longlist voor 2027.',
        robots: 'index, follow',
      },
      content,
    };

    const existing = await strapi.documents(UID).findFirst({ filters: { slug: SLUG } });
    if (existing && !force) {
      log('bestaat al, niets gedaan (gebruik --force om te vervangen):', existing.documentId);
      return;
    }
    if (dryRun) {
      log(existing ? 'zou vervangen:' : 'zou aanmaken:', `/${CATEGORY_SLUG}/${SLUG}`, `(${content.length} blokken, auteur: ${author?.name || 'geen'})`);
      return;
    }
    if (existing) {
      await strapi.documents(UID).update({ documentId: existing.documentId, data, status: 'published' });
      log('vervangen en gepubliceerd:', `/${CATEGORY_SLUG}/${SLUG}`);
    } else {
      await strapi.documents(UID).create({ data, status: 'published' });
      log('aangemaakt en gepubliceerd:', `/${CATEGORY_SLUG}/${SLUG}`);
    }
  } finally {
    await strapi.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
