/**
 * GPX-check voor knooppuntenroutes (admin-menu "GPX-check").
 *
 * Voor elke gepubliceerde route met knooppunten:
 *  - de knooppunten koppelen aan het actuele netwerk van de knooppuntenplanner
 *  - de route via het netwerk berekenen (zoals in de planner)
 *  - vergelijken met de GPX die aan de route hangt: lengte en afwijking van de lijn
 *
 * "Herbouwen" maakt een nieuwe GPX met de planner (waypoints in looprichting,
 * herhalingen inbegrepen), zet hem in de map "gpx", koppelt hem aan de eerste
 * startlocatie en laat Strapi hem inlezen (read_out_gpx). Het oude bestand
 * blijft in de mediabibliotheek staan.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Core } from '@strapi/strapi';

import {
  buildNodeIndex,
  haversineKm,
  modeFromThemeSlug,
  nearestNode,
  plannerPath,
  shortestPath,
  stepCoords,
  type PlannerGraph,
  type PlannerMode,
  type PlannerPath,
} from './node-planner-graph';

export type GpxCheckStatus = 'ok' | 'afwijking' | 'fout' | 'geen-gpx' | 'buiten-netwerk' | 'geen-knooppunten';

export type GpxCheckResult = {
  routeId: number;
  documentId: string;
  title: string;
  href: string;
  mode: PlannerMode;
  status: GpxCheckStatus;
  reasons: string[];
  /** Wat je eraan kan doen (in mensentaal). */
  advice: string;
  numbers: string[];
  gpxKm: number | null;
  networkKm: number | null;
  diffPct: number | null;
  /** 95e percentiel van de afstand tussen GPX en netwerkroute (m), beide richtingen */
  deviationM: number | null;
  gpxPoints: number;
  gpxCreator: string | null;
  hasAuthor: boolean;
  gpxFileName: string | null;
  checkedAt: string;
};

export type GpxCheckReport = {
  startedAt: string | null;
  finishedAt: string | null;
  results: GpxCheckResult[];
};

// Netwerkroute die zo ver afwijkt dat de knooppunten zelf niet kloppen: niet herbouwen.
const IMPLAUSIBLE_PCT = 50;
const IMPLAUSIBLE_M = 2000;
const implausible = (networkKm: number, referenceKm: number) =>
  referenceKm > 0 && (networkKm > referenceKm * 1.5 + 2 || networkKm < referenceKm * 0.6);

// Grenzen voor "afwijking".
const MAX_DIFF_PCT = 7;
const MAX_DEVIATION_M = 75;

const STORE = { type: 'core' as const, name: 'gpx-check' };

type RouteRow = {
  id: number;
  documentId: string;
  locale?: string | null;
  title?: string | null;
  slug?: string | null;
  knooppunten?: string | null;
  theme?: { slug?: string | null } | null;
  route_nodes?: Array<{
    node_number?: string | null;
    order?: number | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
  }> | null;
  route_start_locations?: Array<{
    distance_km?: number | string | null;
    gpx_file?: { id: number; url?: string | null; name?: string | null } | null;
  }> | null;
};

const ROUTE_POPULATE = {
  theme: { select: ['slug'] },
  route_nodes: true,
  route_start_locations: { populate: { gpx_file: { select: ['id', 'url', 'name'] } } },
};

// ---------- GPX lezen ----------

const readUpload = async (url: string | null | undefined) => {
  if (!url || !url.startsWith('/uploads/')) return null;
  try {
    return await fs.readFile(path.join(process.cwd(), 'public', url), 'utf8');
  } catch {
    return null;
  }
};

const parseTrack = (xml: string): Array<[number, number]> => {
  const tag = /<trkpt\b/i.test(xml) ? 'trkpt' : 'rtept';
  const out: Array<[number, number]> = [];
  const re = new RegExp(`<${tag}\\b([^>]*)>`, 'gi');
  for (const match of xml.matchAll(re)) {
    const lat = Number(match[1].match(/lat\s*=\s*["']([-\d.]+)["']/i)?.[1]);
    const lon = Number(match[1].match(/lon\s*=\s*["']([-\d.]+)["']/i)?.[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const last = out[out.length - 1];
    if (last && last[0] === lat && last[1] === lon) continue;
    out.push([lat, lon]);
  }
  return out;
};

const lineKm = (points: Array<[number, number]>) => {
  let km = 0;
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
  return km;
};

// ---------- afwijking tussen twee lijnen ----------

const toXY = (point: [number, number], refLat: number): [number, number] => [
  point[1] * 111_320 * Math.cos((refLat * Math.PI) / 180),
  point[0] * 111_320,
];

const sample = <T>(items: T[], max: number) => {
  if (items.length <= max) return items;
  const step = items.length / max;
  return Array.from({ length: max }, (_, index) => items[Math.floor(index * step)]);
};

/** Afstand (m) van elk punt van `from` tot de lijn `to`; 95e percentiel. */
const deviationP95 = (from: Array<[number, number]>, to: Array<[number, number]>) => {
  if (from.length === 0 || to.length < 2) return null;
  const refLat = to[0][0];
  const line = to.map((point) => toXY(point, refLat));
  const distances: number[] = [];
  for (const point of sample(from, 400)) {
    const [px, py] = toXY(point, refLat);
    let best = Infinity;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSq = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
      const distance = Math.hypot(ax + dx * t - px, ay + dy * t - py);
      if (distance < best) best = distance;
    }
    distances.push(best);
  }
  distances.sort((a, b) => a - b);
  return distances[Math.min(distances.length - 1, Math.floor(distances.length * 0.95))];
};

// ---------- route via het netwerk ----------

type NetworkRoute = {
  /** knooppunt-ids van de route, in volgorde (herhalingen inbegrepen) */
  waypointIds: number[];
  legs: PlannerPath[];
  km: number;
  line: Array<[number, number]>;
  missing: string[];
  hints: string[];
  broken: string[];
  total: number;
};

const routeNumbers = (row: RouteRow) =>
  (row.route_nodes ?? [])
    .slice()
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
    .map((node) => ({
      number: node.node_number ? String(node.node_number).trim() : '',
      lat: Number(node.latitude),
      lng: Number(node.longitude),
    }))
    .filter((node) => Number.isFinite(node.lat) && Number.isFinite(node.lng) && (node.lat !== 0 || node.lng !== 0));

/**
 * Stuk tussen twee knooppunten van de route. De planner verkiest een
 * rechtstreekse verbinding (zonder genummerd knooppunt ertussen), zelfs als
 * die tot 4x langer is. Voor de check en de herbouw is dat te ruim: ligt er
 * onderweg toevallig een ander genummerd knooppunt (bv. een tweede 91 van een
 * ander netwerk), dan maakte de planner een grote omweg. Is de rechtstreekse
 * verbinding meer dan 25% langer dan de kortste weg, dan nemen we de kortste.
 */
const checkLeg = (graph: PlannerGraph, fromId: number, toId: number, mode: PlannerMode): PlannerPath | null => {
  const planned = plannerPath(graph, fromId, toId, mode);
  if (!planned || fromId === toId) return planned;
  const shortest = shortestPath(graph, fromId, toId, mode);
  if (shortest && planned.km > shortest.km * 1.25) return shortest;
  return planned;
};

const buildNetworkRoute = (graph: PlannerGraph, index: ReturnType<typeof buildNodeIndex>, row: RouteRow, mode: PlannerMode): NetworkRoute => {
  const points = routeNumbers(row);
  const waypointIds: number[] = [];
  const missing: string[] = [];
  const hints: string[] = [];
  for (const point of points) {
    const node = nearestNode(index, point.lat, point.lng, mode, point.number, 0.3);
    if (!node || (point.number && node.n !== point.number)) {
      // Tip: staat hetzelfde nummer wat verder, of ligt er een ander nummer op die plek?
      const same = point.number ? nearestNode(index, point.lat, point.lng, mode, point.number, 0.7) : null;
      const other = nearestNode(index, point.lat, point.lng, mode, null, 0.3);
      let hint = 'geen knooppunt in de buurt';
      if (same && same.n === point.number) {
        hint = `ligt ${Math.round(haversineKm(point.lat, point.lng, same.lat, same.lng) * 1000)} m verder: locatie in Strapi aanpassen`;
      } else if (other) {
        hint = `op die plek ligt nu knooppunt ${other.n}: hernummerd?`;
      }
      missing.push(point.number || '?');
      hints.push(`${point.number || '?'} (${hint})`);
      continue;
    }
    waypointIds.push(node.id);
  }

  const legs: PlannerPath[] = [];
  const broken: string[] = [];
  const line: Array<[number, number]> = [];
  let km = 0;
  for (let i = 1; i < waypointIds.length; i++) {
    if (waypointIds[i] === waypointIds[i - 1]) continue;
    const leg = checkLeg(graph, waypointIds[i - 1], waypointIds[i], mode);
    if (!leg) {
      broken.push(`${graph.nodes.get(waypointIds[i - 1])?.n} › ${graph.nodes.get(waypointIds[i])?.n}`);
      continue;
    }
    legs.push(leg);
    km += leg.km;
    for (const step of leg.steps) {
      const coords = stepCoords(step);
      for (let c = 0; c + 1 < coords.length; c += 2) {
        const point: [number, number] = [coords[c], coords[c + 1]];
        const last = line[line.length - 1];
        if (last && last[0] === point[0] && last[1] === point[1]) continue;
        line.push(point);
      }
    }
  }
  return { waypointIds, legs, km, line, missing, hints, broken, total: points.length };
};

const routeMode = (row: RouteRow) => modeFromThemeSlug(row.theme?.slug || 'wandelroutes');
const routeHref = (row: RouteRow) => `/${row.theme?.slug || 'wandelroutes'}/${row.slug}`;

// ---------- check ----------

const checkRow = async (graph: PlannerGraph, index: ReturnType<typeof buildNodeIndex>, row: RouteRow): Promise<GpxCheckResult> => {
  const mode = routeMode(row);
  const file = row.route_start_locations?.[0]?.gpx_file ?? null;
  const numbers = routeNumbers(row).map((point) => point.number);
  const base: GpxCheckResult = {
    routeId: row.id,
    documentId: row.documentId,
    title: row.title || 'Zonder titel',
    href: routeHref(row),
    mode,
    status: 'ok',
    reasons: [],
    advice: '',
    numbers,
    gpxKm: null,
    networkKm: null,
    diffPct: null,
    deviationM: null,
    gpxPoints: 0,
    gpxCreator: null,
    hasAuthor: false,
    gpxFileName: file?.name ?? null,
    checkedAt: new Date().toISOString(),
  };

  const network = buildNetworkRoute(graph, index, row, mode);
  base.networkKm = network.line.length > 1 ? Math.round(network.km * 100) / 100 : null;

  // Geen (bruikbare) knooppunten ingevuld: niets om mee te vergelijken.
  if (network.total < 2) {
    base.status = 'geen-knooppunten';
    base.reasons.push(network.total ? 'Maar één knooppunt ingevuld' : 'Geen knooppunten ingevuld bij de route');
    base.advice = 'Niet te controleren. Is het een knooppuntenroute? Vul dan de knooppunten in bij de route in Strapi.';
    return base;
  }
  // Geen enkel knooppunt gevonden: het gebied zit niet in de planner (bv. Nederland of Wallonië zonder netwerk).
  if (network.missing.length === network.total) {
    base.status = 'buiten-netwerk';
    base.reasons.push(`Geen enkel van de ${network.total} knooppunten gevonden in het ${mode === 'fietsen' ? 'fiets' : 'wandel'}netwerk van de planner`);
    base.advice =
      'Meestal ligt de route in een gebied dat nog niet in de knooppuntenplanner zit. Niets te doen; de GPX blijft zoals hij is.';
    return base;
  }
  if (network.missing.length) {
    base.reasons.push(`Knooppunt niet gevonden: ${network.hints.join('; ')}`);
  }
  if (network.broken.length) base.reasons.push(`Geen verbinding in het netwerk tussen ${network.broken.join('; ')}`);

  const xml = await readUpload(file?.url);
  if (!xml) {
    base.status = 'geen-gpx';
    base.reasons.unshift('Geen GPX gekoppeld of bestand niet gevonden');
    base.advice = network.missing.length || network.broken.length ? 'Verbeter eerst de knooppunten, dan kan de planner een GPX maken.' : 'Vink de route aan en klik "Herbouw GPX" om een GPX te maken met de planner.';
    return base;
  }
  const track = parseTrack(xml);
  base.gpxPoints = track.length;
  base.gpxCreator = xml.match(/<gpx\b[^>]*\bcreator\s*=\s*["']([^"']*)["']/i)?.[1] ?? null;
  base.hasAuthor = /<author\b/i.test(xml);
  if (track.length < 2) {
    base.status = 'fout';
    base.reasons.unshift('GPX bevat geen spoor');
    base.advice = 'Het GPX-bestand is leeg of kapot. Herbouw de GPX met de planner.';
    return base;
  }
  base.gpxKm = Math.round(lineKm(track) * 100) / 100;

  if (network.missing.length || network.broken.length || network.line.length < 2) {
    base.status = 'fout';
    base.advice = network.missing.length
      ? 'Open de route in Strapi en pas bij Knooppunten het nummer of de locatie aan zoals hierboven aangegeven. Daarna opnieuw checken; herbouwen kan pas als alle knooppunten gevonden worden.'
      : 'Twee opeenvolgende knooppunten zijn niet verbonden in het netwerk. Kijk de volgorde van de knooppunten na in Strapi (ontbreekt er een tussenin?).';
    return base;
  }

  base.diffPct = Math.round(((base.gpxKm - network.km) / network.km) * 1000) / 10;
  const there = deviationP95(track, network.line);
  const back = deviationP95(network.line, track);
  base.deviationM = there === null || back === null ? null : Math.round(Math.max(there, back));

  // De planner komt op een totaal andere route uit (bv. 374 km voor een route van 8 km): dan kloppen
  // de knooppunten van de route niet (verkeerde nummers of locaties). Herbouwen zou een foute GPX geven.
  if (Math.abs(base.diffPct) > IMPLAUSIBLE_PCT || (base.deviationM ?? 0) > IMPLAUSIBLE_M) {
    base.status = 'fout';
    base.reasons.push(
      `Via deze knooppunten komt de planner op ${base.networkKm} km uit, de GPX is ${base.gpxKm} km. De knooppunten van de route kloppen waarschijnlijk niet.`,
    );
    base.advice =
      'Niet herbouwen: dat zou een verkeerde GPX geven. Open de route in Strapi en kijk bij Knooppunten de nummers, volgorde en locaties na (staat er een knooppunt van een ander netwerk of een andere gemeente tussen?). Daarna opnieuw checken.';
    return base;
  }

  if (Math.abs(base.diffPct) > MAX_DIFF_PCT) {
    base.reasons.push(`Lengte wijkt ${base.diffPct > 0 ? '+' : ''}${base.diffPct}% af (GPX ${base.gpxKm} km, netwerk ${base.networkKm} km)`);
  }
  if ((base.deviationM ?? 0) > MAX_DEVIATION_M) {
    base.reasons.push(`Lijn wijkt tot ${base.deviationM} m af van het netwerk`);
  }
  if (base.hasAuthor) base.reasons.push('GPX bevat een author-veld');
  base.status = base.reasons.length ? 'afwijking' : 'ok';
  if (base.status === 'afwijking') {
    base.advice =
      base.reasons.length === 1 && base.hasAuthor
        ? 'Enkel de naam van de maker staat in de GPX. Herbouwen maakt een schone GPX.'
        : 'De GPX volgt het huidige netwerk niet. Vink de route aan en klik "Herbouw GPX": de planner maakt een nieuwe GPX via deze knooppunten.';
  }
  return base;
};

const loadRows = async (strapi: Core.Strapi, where: Record<string, unknown> = {}) => {
  const rows: RouteRow[] = [];
  for (let offset = 0; ; offset += 200) {
    const batch = (await strapi.db.query('api::route.route').findMany({
      where: { publishedAt: { $notNull: true }, ...where },
      select: ['id', 'documentId', 'locale', 'title', 'slug', 'knooppunten'],
      populate: ROUTE_POPULATE,
      orderBy: { id: 'asc' },
      offset,
      limit: 200,
    })) as RouteRow[];
    rows.push(...batch.filter((row) => row.slug && (row.route_nodes?.length ?? 0) >= 2));
    if (batch.length < 200) break;
  }
  return rows;
};

// ---------- rapport + achtergrondtaak ----------

const progress = { running: false, done: 0, total: 0 };

export const getGpxCheckReport = async (strapi: Core.Strapi) => {
  const report = ((await strapi.store(STORE).get({ key: 'report' })) as GpxCheckReport | null) ?? {
    startedAt: null,
    finishedAt: null,
    results: [],
  };
  return { ...report, progress: { ...progress } };
};

const saveReport = (strapi: Core.Strapi, report: GpxCheckReport) => strapi.store(STORE).set({ key: 'report', value: report });

const getGraph = (strapi: Core.Strapi): Promise<PlannerGraph> =>
  strapi.service('api::node-planner.node-planner').getGraph();

/** Alle routes nakijken (op de achtergrond). */
export const startGpxCheck = async (strapi: Core.Strapi) => {
  if (progress.running) return { started: false, message: 'De check loopt al' };
  progress.running = true;
  progress.done = 0;
  progress.total = 0;

  void (async () => {
    const report: GpxCheckReport = { startedAt: new Date().toISOString(), finishedAt: null, results: [] };
    try {
      const graph = await getGraph(strapi);
      const index = buildNodeIndex(graph);
      const rows = await loadRows(strapi);
      progress.total = rows.length;
      for (const row of rows) {
        try {
          report.results.push(await checkRow(graph, index, row));
        } catch (error: any) {
          strapi.log.warn(`[gpx-check] route ${row.id}: ${error?.message}`);
        }
        progress.done += 1;
        if (progress.done % 100 === 0) {
          await saveReport(strapi, report);
          // Even ademen, zodat de site vlot blijft tijdens de check.
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
      report.finishedAt = new Date().toISOString();
      await saveReport(strapi, report);
      strapi.log.info(`[gpx-check] klaar: ${report.results.length} routes`);
    } catch (error: any) {
      strapi.log.error(`[gpx-check] mislukt: ${error?.message}`);
    } finally {
      progress.running = false;
    }
  })();

  return { started: true };
};

// ---------- herbouwen ----------

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const buildGpxXml = (graph: PlannerGraph, title: string, href: string, network: NetworkRoute) => {
  // Waypoints: elke passage van een genummerd knooppunt, in looprichting.
  const wpts: string[] = [];
  const push = (id: number) => {
    const node = graph.nodes.get(id);
    if (!node || node.n === '') return;
    wpts.push(`  <wpt lat="${node.lat}" lon="${node.lng}"><name>${escapeXml(node.n)}</name><type>Knooppunt</type></wpt>`);
  };
  if (network.legs[0]) push(network.legs[0].nodeIds[0]);
  for (const leg of network.legs) for (const id of leg.nodeIds.slice(1)) push(id);

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Routezoeker" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${escapeXml(title)}</name><link href="https://www.routezoeker.com${escapeXml(href)}"><text>Routezoeker</text></link></metadata>
${wpts.join('\n')}
  <trk>
    <name>${escapeXml(title)}</name>
    <trkseg>
${network.line.map(([lat, lng]) => `      <trkpt lat="${lat}" lon="${lng}"></trkpt>`).join('\n')}
    </trkseg>
  </trk>
</gpx>
`;
};

const fileNameFor = (title: string) =>
  `${
    title
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'route'
  }.gpx`;

/**
 * Nieuwe GPX maken, uploaden in map "gpx" en koppelen aan de route.
 * `relink` koppelt het bestand aan het concept en laat Strapi de GPX inlezen;
 * die functie komt uit src/index.ts (zelfde code als bij opslaan in de admin).
 */
export const rebuildRouteGpx = async (
  strapi: Core.Strapi,
  documentId: string,
  relink: (draftId: number, fileId: number) => Promise<void>
) => {
  const [row] = await loadRows(strapi, { documentId });
  if (!row) throw new Error('Route niet gevonden of niet gepubliceerd');
  const graph = await getGraph(strapi);
  const index = buildNodeIndex(graph);
  const mode = routeMode(row);
  const network = buildNetworkRoute(graph, index, row, mode);
  if (network.missing.length) throw new Error(`Knooppunten niet in het netwerk: ${network.missing.join(', ')}`);
  if (network.broken.length) throw new Error(`Geen verbinding: ${network.broken.join('; ')}`);
  if (network.line.length < 2) throw new Error('Geen route via het netwerk');
  // Veiligheid: nooit een GPX maken die totaal anders is dan de huidige route.
  const currentKm = Number(row.route_start_locations?.[0]?.distance_km) || 0;
  if (implausible(network.km, currentKm)) {
    throw new Error(
      `Niet herbouwd: via de knooppunten wordt het ${Math.round(network.km * 10) / 10} km, de route is nu ${currentKm} km. Kijk eerst de knooppunten na.`,
    );
  }

  const title = row.title || 'Route';
  const xml = buildGpxXml(graph, title, routeHref(row), network);
  const name = fileNameFor(title);
  const tmp = path.join(os.tmpdir(), `gpx-check-${Date.now()}-${name}`);
  await fs.writeFile(tmp, xml, 'utf8');

  try {
    const folder = (await strapi.db.query('plugin::upload.folder').findOne({ where: { name: 'gpx' } })) as { id: number } | null;
    const uploaded = await strapi.plugin('upload').service('upload').upload({
      data: { fileInfo: { name, folder: folder?.id } },
      files: { filepath: tmp, originalFilename: name, mimetype: 'application/gpx+xml', size: Buffer.byteLength(xml) },
    });
    const file = (Array.isArray(uploaded) ? uploaded[0] : uploaded) as { id: number; name: string } | undefined;
    if (!file?.id) throw new Error('Upload mislukt');

    const draft = (await strapi.db.query('api::route.route').findOne({
      where: { documentId, ...(row.locale ? { locale: row.locale } : {}), publishedAt: { $null: true } },
      select: ['id'],
    })) as { id: number } | null;
    if (!draft?.id) throw new Error('Geen conceptversie van de route gevonden');

    await relink(draft.id, file.id);
    await strapi.documents('api::route.route').publish({ documentId, ...(row.locale ? { locale: row.locale } : {}) } as any);

    return { fileId: file.id, fileName: file.name, networkKm: Math.round(network.km * 100) / 100 };
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
};

/** Na een herbouw: de route opnieuw nakijken en het rapport bijwerken. */
export const recheckRoute = async (strapi: Core.Strapi, documentId: string) => {
  const [row] = await loadRows(strapi, { documentId });
  if (!row) return null;
  const graph = await getGraph(strapi);
  const result = await checkRow(graph, buildNodeIndex(graph), row);
  const report = ((await strapi.store(STORE).get({ key: 'report' })) as GpxCheckReport | null) ?? {
    startedAt: null,
    finishedAt: null,
    results: [],
  };
  const others = report.results.filter((item) => item.documentId !== documentId);
  await saveReport(strapi, { ...report, results: [...others, result] });
  return result;
};
