import fs from 'node:fs/promises';
import path from 'node:path';
import type { Core } from '@strapi/strapi';

type UploadFile = {
  url?: string | null;
};

type RouteAddress = {
  latitude?: number | string | null;
  longitude?: number | string | null;
  province?: { id?: number | string | null } | null;
  country?: { id?: number | string | null } | null;
  [key: string]: unknown;
};

type RouteStartLocation = {
  name?: string | null;
  description?: string | null;
  address?: RouteAddress | null;
  gpx_file?: UploadFile | null;
  distance_km?: number | string | null;
  duration_minutes?: number | null;
  elevation_gain?: number | null;
  elevation_loss?: number | null;
  route_geometry?: unknown;
  elevation_profile?: unknown;
  read_out_gpx?: boolean | null;
  [key: string]: unknown;
};

type RouteEndLocation = {
  name?: string | null;
  description?: string | null;
  address?: RouteAddress | null;
  [key: string]: unknown;
};

type RouteWaypoint = {
  title?: string | null;
  description?: unknown;
  latitude?: number | string | null;
  longitude?: number | string | null;
  [key: string]: unknown;
};

type RouteNode = {
  node_number?: string | null;
  label?: string | null;
  order?: number | null;
  segment_distance_km?: number | null;
  cumulative_distance_km?: number | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  [key: string]: unknown;
};

type RouteEntity = {
  id: number;
  title?: string | null;
  excerpt?: string | null;
  knooppunten?: string | null;
  knooppunten_afstand?: string | null;
  route_geometry?: unknown;
  route_start_locations?: RouteStartLocation[] | null;
  route_end_locations?: RouteEndLocation[] | null;
  route_waypoints?: RouteWaypoint[] | null;
  route_nodes?: RouteNode[] | null;
};

type GpxPoint = {
  lat: number;
  lon: number;
  ele: number | null;
  time: Date | null;
};

type ParsedGpxWaypoint = {
  name: string | null;
  desc: string | null;
  cmt: string | null;
  lat: number;
  lon: number;
};

type ParsedGpx = {
  title: string | null;
  description: string | null;
  distanceKm: number;
  durationMinutes: number | null;
  elevationGain: number | null;
  elevationLoss: number | null;
  routeGeometry: {
    type: 'LineString';
    coordinates: Array<[number, number] | [number, number, number]>;
  };
  elevationProfile: Array<{ distance_km: number; elevation: number | null }>;
  start: { latitude: number; longitude: number };
  end: { latitude: number; longitude: number };
  waypoints: RouteWaypoint[];
};

const MAX_ELEVATION_PROFILE_POINTS = 250;
const EARTH_RADIUS_KM = 6371;
const NODE_MATCH_DISTANCE_METERS = 50;

const round = (value: number, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const asText = (value: unknown) => {
  if (typeof value !== 'string') {
    return '';
  }

  return value.trim();
};

const decodeXml = (value: string | null) => {
  if (!value) {
    return null;
  }

  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
};

const pickFirstNonEmpty = (...values: Array<unknown>) => {
  for (const value of values) {
    const text = asText(value);
    if (text) {
      return text;
    }
  }

  return null;
};

const clampProfilePoints = (points: ParsedGpx['elevationProfile']) => {
  if (points.length <= MAX_ELEVATION_PROFILE_POINTS) {
    return points;
  }

  const step = Math.ceil(points.length / MAX_ELEVATION_PROFILE_POINTS);
  return points.filter((_, index) => index % step === 0 || index === points.length - 1);
};

const buildAddress = (
  address: RouteAddress | null | undefined,
  latitude: number,
  longitude: number
): RouteAddress => ({
  ...(address ?? {}),
  latitude: round(latitude, 6),
  longitude: round(longitude, 6),
});

const toBlocks = (text: string) => [
  {
    type: 'paragraph',
    children: [
      {
        type: 'text',
        text,
      },
    ],
  },
];

const getFilePath = (file: UploadFile | null | undefined) => {
  const url = file?.url;

  if (!url || !url.startsWith('/uploads/')) {
    return null;
  }

  return path.join(process.cwd(), 'public', url);
};

const readGpxFile = async (file: UploadFile | null | undefined) => {
  const filePath = getFilePath(file);

  if (!filePath) {
    return null;
  }

  return fs.readFile(filePath, 'utf8');
};

const escapeTag = (tagName: string) => tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getTagText = (xml: string, tagName: string) => {
  const match = xml.match(new RegExp(`<${escapeTag(tagName)}\\b[^>]*>([\\s\\S]*?)</${escapeTag(tagName)}>`, 'i'));
  return decodeXml(match?.[1] ?? null);
};

const getAllBlocks = (xml: string, tagName: string) => {
  const matches = xml.matchAll(
    new RegExp(`<${escapeTag(tagName)}\\b[^>]*>([\\s\\S]*?)</${escapeTag(tagName)}>`, 'gi')
  );

  return Array.from(matches, (match) => match[1]);
};

const getAttributeValue = (tag: string, attribute: string) => {
  const match = tag.match(new RegExp(`${attribute}=["']([^"']+)["']`, 'i'));
  return decodeXml(match?.[1] ?? null);
};

const parseNumber = (value: string | null) => {
  if (!value) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseDate = (value: string | null) => {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const parsePoints = (xml: string, pointTagName: string): GpxPoint[] => {
  const matches = xml.matchAll(
    new RegExp(`<${escapeTag(pointTagName)}\\b([^>]*)>([\\s\\S]*?)</${escapeTag(pointTagName)}>`, 'gi')
  );

  return Array.from(matches, ([, attrs, inner]) => {
    const lat = parseNumber(getAttributeValue(attrs, 'lat'));
    const lon = parseNumber(getAttributeValue(attrs, 'lon'));

    if (lat === null || lon === null) {
      return null;
    }

    return {
      lat,
      lon,
      ele: parseNumber(getTagText(inner, 'ele')),
      time: parseDate(getTagText(inner, 'time')),
    };
  }).filter((point): point is GpxPoint => point !== null);
};

const parseWaypoints = (xml: string): ParsedGpxWaypoint[] => {
  const matches = xml.matchAll(/<wpt\b([^>]*)>([\s\S]*?)<\/wpt>/gi);

  return Array.from(matches, ([, attrs, inner]) => {
    const lat = parseNumber(getAttributeValue(attrs, 'lat'));
    const lon = parseNumber(getAttributeValue(attrs, 'lon'));

    if (lat === null || lon === null) {
      return null;
    }

    return {
      name: getTagText(inner, 'name'),
      desc: getTagText(inner, 'desc'),
      cmt: getTagText(inner, 'cmt'),
      lat,
      lon,
    };
  }).filter((waypoint): waypoint is ParsedGpxWaypoint => waypoint !== null);
};

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const distanceBetweenCoordinatePairsMeters = (
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
) =>
  distanceBetweenPointsKm(
    { lat: a.latitude, lon: a.longitude, ele: null, time: null },
    { lat: b.latitude, lon: b.longitude, ele: null, time: null }
  ) * 1000;

type CandidateNode = {
  id: number;
  number: string | null;
  latitude: number;
  longitude: number;
};

type MatchedRouteNode = {
  number: string | null;
  latitude: number;
  longitude: number;
};

const parseRelationId = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
};

const extractRouteAreaFilter = (route: RouteEntity) => {
  const startAddress = Array.isArray(route.route_start_locations) ? route.route_start_locations[0]?.address : null;

  return {
    provinceId: parseRelationId(startAddress?.province?.id),
    countryId: parseRelationId(startAddress?.country?.id),
  };
};

const buildRouteBounds = (parsed: ParsedGpx) => {
  let minLongitude = Number.POSITIVE_INFINITY;
  let maxLongitude = Number.NEGATIVE_INFINITY;
  let minLatitude = Number.POSITIVE_INFINITY;
  let maxLatitude = Number.NEGATIVE_INFINITY;

  for (const coordinate of parsed.routeGeometry.coordinates) {
    minLongitude = Math.min(minLongitude, coordinate[0]);
    maxLongitude = Math.max(maxLongitude, coordinate[0]);
    minLatitude = Math.min(minLatitude, coordinate[1]);
    maxLatitude = Math.max(maxLatitude, coordinate[1]);
  }

  return {
    minLongitude,
    maxLongitude,
    minLatitude,
    maxLatitude,
  };
};

const buildCumulativeDistancesFromSegments = (distances: number[]) =>
  distances.reduce<number[]>((accumulator, distance, index) => {
    const previous = index === 0 ? 0 : accumulator[index];
    accumulator.push(previous + distance);
    return accumulator;
  }, [0]);

const normalizeNodeDistances = (
  rawDistances: number[],
  nodeCount: number,
  expectedTotalDistanceKm?: number
) => {
  if (nodeCount === 0) {
    return [] as number[];
  }

  const candidates: number[][] = [];
  const monotonicRawDistances = rawDistances.every((value, index) => index === 0 || value >= rawDistances[index - 1]);

  if (rawDistances.length === nodeCount) {
    candidates.push(rawDistances);

    if ((rawDistances[0] ?? 0) > 0) {
      candidates.push([0, ...rawDistances.slice(0, -1)]);
    }
  } else if (rawDistances.length === nodeCount - 1) {
    candidates.push(buildCumulativeDistancesFromSegments(rawDistances));

    if (monotonicRawDistances) {
      candidates.push([0, ...rawDistances]);
    }
  } else if (rawDistances.length === 1 && nodeCount > 1) {
    candidates.push(
      Array.from({ length: nodeCount }, (_, index) =>
        index === 0 ? 0 : (rawDistances[0] / (nodeCount - 1)) * index
      )
    );
  }

  if (candidates.length === 0) {
    return [] as number[];
  }

  const scaleFactors = [1, 0.1, 0.01, 0.001];
  let bestCandidate = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    for (const scaleFactor of scaleFactors) {
      const scaledCandidate = candidate.map((value) => value * scaleFactor);
      const firstDistancePenalty = Math.abs(scaledCandidate[0] ?? 0) * 5;
      const finalDistance = scaledCandidate[scaledCandidate.length - 1] ?? 0;
      const totalDistancePenalty =
        typeof expectedTotalDistanceKm === 'number' && Number.isFinite(expectedTotalDistanceKm) && expectedTotalDistanceKm > 0
          ? Math.abs(finalDistance - expectedTotalDistanceKm)
          : finalDistance;
      const score = firstDistancePenalty + totalDistancePenalty;

      if (score < bestScore) {
        bestScore = score;
        bestCandidate = scaledCandidate;
      }
    }
  }

  return bestCandidate;
};

const parseNodeSequence = (
  nodesValue: string | null | undefined,
  distancesValue: string | null | undefined,
  expectedTotalDistanceKm?: number
) => {
  const nodeNumbers = Array.from(
    (nodesValue ?? '').matchAll(/\d+[A-Za-z]?/g),
    (match) => match[0].trim()
  ).filter(Boolean);

  if (nodeNumbers.length === 0) {
    return {
      nodeNumbers,
      cumulativeDistances: [] as number[],
    };
  }

  const rawDistances = Array.from(
    (distancesValue ?? '').matchAll(/\d+(?:[.,]\d+)?/g),
    (match) => Number.parseFloat(match[0].replace(',', '.'))
  ).filter((value) => Number.isFinite(value));

  const cumulativeDistances = normalizeNodeDistances(
    rawDistances,
    nodeNumbers.length,
    expectedTotalDistanceKm
  );

  return {
    nodeNumbers,
    cumulativeDistances,
  };
};

/**
 * Afstand langs het GPX-spoor tot elk knooppunt (km), in looprichting.
 * Per knooppunt zoeken we vanaf de vorige positie verder op het spoor naar de
 * eerste passage binnen 75 m en nemen daar het dichtste punt. Zo kloppen ook
 * lussen (start = eind) en knooppunten die twee keer gepasseerd worden.
 */
const alongTrackDistances = (
  nodes: MatchedRouteNode[],
  coordinates: Array<[number, number] | [number, number, number]> | undefined
): number[] | undefined => {
  if (!coordinates || coordinates.length < 2 || nodes.length === 0) return undefined;
  const cumulative: number[] = [0];
  for (let i = 1; i < coordinates.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        distanceBetweenCoordinatePairsMeters(
          { latitude: coordinates[i - 1][1], longitude: coordinates[i - 1][0] },
          { latitude: coordinates[i][1], longitude: coordinates[i][0] }
        ) /
          1000
    );
  }
  const NEAR_M = 75;
  const out: number[] = [];
  let from = 0;
  for (let n = 0; n < nodes.length; n++) {
    const node = nodes[n];
    const isLast = n === nodes.length - 1;
    let bestIndex = -1;
    let bestDistance = Infinity;
    let inRun = false;
    let globalIndex = from;
    let globalDistance = Infinity;
    for (let i = from; i < coordinates.length; i++) {
      const d = distanceBetweenCoordinatePairsMeters(
        { latitude: node.latitude, longitude: node.longitude },
        { latitude: coordinates[i][1], longitude: coordinates[i][0] }
      );
      if (d < globalDistance) {
        globalDistance = d;
        globalIndex = i;
      }
      if (d <= NEAR_M) {
        inRun = true;
        if (d < bestDistance || (isLast && d <= bestDistance)) {
          bestDistance = d;
          bestIndex = i;
        }
      } else if (inRun && !isLast) {
        break;
      }
    }
    const index = bestIndex >= 0 ? bestIndex : globalIndex;
    out.push(cumulative[index]);
    from = index;
  }
  return out;
};

const buildRouteNodes = (
  nodes: MatchedRouteNode[],
  cumulativeDistancesFromRoute?: number[],
  trackCoordinates?: Array<[number, number] | [number, number, number]>
): RouteNode[] => {
  let cumulativeDistanceKm = 0;
  if (!cumulativeDistancesFromRoute || cumulativeDistancesFromRoute.length !== nodes.length) {
    cumulativeDistancesFromRoute = alongTrackDistances(nodes, trackCoordinates);
  }

  return nodes.map((node, index) => {
    const previousNode = index > 0 ? nodes[index - 1] : null;
    const cumulativeDistanceFromRoute = cumulativeDistancesFromRoute?.[index];
    const previousCumulativeDistanceFromRoute =
      index > 0 ? cumulativeDistancesFromRoute?.[index - 1] : 0;
    const segmentDistanceKm =
      typeof cumulativeDistanceFromRoute === 'number'
        ? Math.max(0, cumulativeDistanceFromRoute - (previousCumulativeDistanceFromRoute ?? 0))
        : previousNode
          ? distanceBetweenCoordinatePairsMeters(
              { latitude: previousNode.latitude, longitude: previousNode.longitude },
              { latitude: node.latitude, longitude: node.longitude }
            ) / 1000
          : 0;

    cumulativeDistanceKm =
      typeof cumulativeDistanceFromRoute === 'number'
        ? cumulativeDistanceFromRoute
        : cumulativeDistanceKm + segmentDistanceKm;

    return {
      node_number: node.number,
      label: node.number,
      order: index + 1,
      segment_distance_km: round(segmentDistanceKm, 2),
      cumulative_distance_km: round(cumulativeDistanceKm, 2),
      latitude: round(node.latitude, 6),
      longitude: round(node.longitude, 6),
    };
  });
};

const buildCanonicalRouteNodes = (
  nodeNumbers: string[],
  coordinatesByIndex: MatchedRouteNode[],
  cumulativeDistances: number[]
): RouteNode[] =>
  nodeNumbers.map((nodeNumber, index) => {
    const cumulativeDistanceKm = cumulativeDistances[index] ?? 0;
    const previousCumulativeDistanceKm = index > 0 ? (cumulativeDistances[index - 1] ?? 0) : 0;
    const coordinates = coordinatesByIndex[index];

    return {
      node_number: nodeNumber,
      label: nodeNumber,
      order: index + 1,
      segment_distance_km: round(Math.max(0, cumulativeDistanceKm - previousCumulativeDistanceKm), 2),
      cumulative_distance_km: round(cumulativeDistanceKm, 2),
      latitude: coordinates ? round(coordinates.latitude, 6) : null,
      longitude: coordinates ? round(coordinates.longitude, 6) : null,
    };
  });

const findMatchedRouteNodes = async (
  strapi: Core.Strapi,
  route: RouteEntity,
  parsed: ParsedGpx
) => {
  const { nodeNumbers, cumulativeDistances } = parseNodeSequence(
    route.knooppunten,
    route.knooppunten_afstand,
    parsed.distanceKm
  );
  const { provinceId, countryId } = extractRouteAreaFilter(route);
  const bounds = buildRouteBounds(parsed);
  const boundsPadding = 0.01;

  const baseFilters = {
    latitude: {
      $gte: bounds.minLatitude - boundsPadding,
      $lte: bounds.maxLatitude + boundsPadding,
    },
    longitude: {
      $gte: bounds.minLongitude - boundsPadding,
      $lte: bounds.maxLongitude + boundsPadding,
    },
  };

  const findCandidates = async (filters: Record<string, unknown>) =>
    (await strapi.entityService.findMany('api::node.node', {
      filters,
      fields: ['id', 'number', 'latitude', 'longitude'],
      publicationState: 'preview',
      limit: 50000,
    })) as Array<{ id: number; number?: string | null; latitude?: number | string | null; longitude?: number | string | null }>;

  let candidates = await findCandidates({
    ...baseFilters,
    ...(provinceId
      ? {
          province: {
            id: provinceId,
          },
        }
      : {}),
    ...(countryId
      ? {
          country: {
            id: countryId,
          },
        }
      : {}),
  });

  if (candidates.length === 0) {
    candidates = await findCandidates(baseFilters);
  }

  const normalizedCandidates = candidates
    .map((candidate) => {
      const latitude = typeof candidate.latitude === 'number' ? candidate.latitude : Number(candidate.latitude);
      const longitude = typeof candidate.longitude === 'number' ? candidate.longitude : Number(candidate.longitude);

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return null;
      }

      return {
        id: candidate.id,
        number: candidate.number ?? null,
        latitude,
        longitude,
      };
    })
    .filter((candidate): candidate is CandidateNode => candidate !== null);

  const matchedNodes: MatchedRouteNode[] = [];
  const lastSeenTrackIndexByNodeId = new Map<number, number>();

  for (let trackIndex = 0; trackIndex < parsed.routeGeometry.coordinates.length; trackIndex += 1) {
    const coordinate = parsed.routeGeometry.coordinates[trackIndex];
    const trackPoint = {
      longitude: coordinate[0],
      latitude: coordinate[1],
    };

    let nearestNode: CandidateNode | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const candidate of normalizedCandidates) {
      const distance = distanceBetweenCoordinatePairsMeters(trackPoint, candidate);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestNode = candidate;
      }
    }

    if (!nearestNode || nearestDistance > NODE_MATCH_DISTANCE_METERS) {
      continue;
    }

    const previousMatch = matchedNodes[matchedNodes.length - 1];
    const lastSeenTrackIndex = lastSeenTrackIndexByNodeId.get(nearestNode.id);

    if (
      previousMatch &&
      previousMatch.number === nearestNode.number &&
      previousMatch.latitude === nearestNode.latitude &&
      previousMatch.longitude === nearestNode.longitude
    ) {
      continue;
    }

    if (lastSeenTrackIndex !== undefined && trackIndex - lastSeenTrackIndex < 10) {
      continue;
    }

    matchedNodes.push({
      number: nearestNode.number,
      latitude: nearestNode.latitude,
      longitude: nearestNode.longitude,
    });
    lastSeenTrackIndexByNodeId.set(nearestNode.id, trackIndex);
  }

  if (nodeNumbers.length === matchedNodes.length && cumulativeDistances.length === nodeNumbers.length) {
    return buildCanonicalRouteNodes(nodeNumbers, matchedNodes, cumulativeDistances);
  }

  const routeCumulativeDistances =
    nodeNumbers.length === matchedNodes.length ? cumulativeDistances : undefined;

  return buildRouteNodes(matchedNodes, routeCumulativeDistances, parsed.routeGeometry.coordinates);
};

const findRouteNodesFromWaypoints = async (
  strapi: Core.Strapi,
  route: RouteEntity,
  parsed: ParsedGpx
) => {
  const { nodeNumbers, cumulativeDistances } = parseNodeSequence(
    route.knooppunten,
    route.knooppunten_afstand,
    parsed.distanceKm
  );
  const { provinceId, countryId } = extractRouteAreaFilter(route);
  const waypointNumbers = parsed.waypoints
    .map((waypoint) => asText(waypoint.title))
    .filter((value): value is string => Boolean(value));

  if (waypointNumbers.length === 0) {
    return [];
  }

  const uniqueWaypointNumbers = Array.from(new Set(waypointNumbers));
  const candidates = (await strapi.entityService.findMany('api::node.node', {
    filters: {
      number: {
        $in: uniqueWaypointNumbers,
      },
      ...(provinceId
        ? {
            province: {
              id: provinceId,
            },
          }
        : {}),
      ...(countryId
        ? {
            country: {
              id: countryId,
            },
          }
        : {}),
    },
    fields: ['id', 'number', 'latitude', 'longitude'],
    publicationState: 'preview',
    limit: uniqueWaypointNumbers.length * 20,
  })) as Array<{ id: number; number?: string | null; latitude?: number | string | null; longitude?: number | string | null }>;

  const candidatesByNumber = new Map<string, CandidateNode[]>();

  for (const candidate of candidates) {
    const number = asText(candidate.number);
    const latitude = typeof candidate.latitude === 'number' ? candidate.latitude : Number(candidate.latitude);
    const longitude = typeof candidate.longitude === 'number' ? candidate.longitude : Number(candidate.longitude);

    if (!number || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      continue;
    }

    const existing = candidatesByNumber.get(number) ?? [];
    existing.push({
      id: candidate.id,
      number,
      latitude,
      longitude,
    });
    candidatesByNumber.set(number, existing);
  }

  const routeNodes: MatchedRouteNode[] = [];

  for (const waypoint of parsed.waypoints) {
    const number = asText(waypoint.title);

    if (!number) {
      continue;
    }

    const candidatesForNumber = candidatesByNumber.get(number) ?? [];

    const waypointCoordinate = {
      latitude: Number(waypoint.latitude),
      longitude: Number(waypoint.longitude),
    };

    let nearestCandidate: CandidateNode | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const candidate of candidatesForNumber) {
      const distance = distanceBetweenCoordinatePairsMeters(waypointCoordinate, candidate);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestCandidate = candidate;
      }
    }

    const matchedLatitude = nearestCandidate
      ? nearestCandidate.latitude
      : Number(waypoint.latitude);
    const matchedLongitude = nearestCandidate
      ? nearestCandidate.longitude
      : Number(waypoint.longitude);
    const previousMatch = routeNodes[routeNodes.length - 1];

    if (
      previousMatch &&
      previousMatch.number === number &&
      previousMatch.latitude === matchedLatitude &&
      previousMatch.longitude === matchedLongitude
    ) {
      continue;
    }

    routeNodes.push({
      number,
      latitude: matchedLatitude,
      longitude: matchedLongitude,
    });
  }

  if (nodeNumbers.length === routeNodes.length && cumulativeDistances.length === nodeNumbers.length) {
    return buildCanonicalRouteNodes(nodeNumbers, routeNodes, cumulativeDistances);
  }

  const routeCumulativeDistances =
    nodeNumbers.length === routeNodes.length &&
    nodeNumbers.every((nodeNumber, index) => nodeNumber === routeNodes[index]?.number)
      ? cumulativeDistances
      : undefined;

  return buildRouteNodes(routeNodes, routeCumulativeDistances, parsed.routeGeometry.coordinates);
};

const distanceBetweenPointsKm = (from: GpxPoint, to: GpxPoint) => {
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLon = toRadians(to.lon - from.lon);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const cleanConsecutiveDuplicates = (points: GpxPoint[]) =>
  points.filter((point, index) => {
    if (index === 0) {
      return true;
    }

    const previous = points[index - 1];
    return (
      previous.lat !== point.lat ||
      previous.lon !== point.lon ||
      previous.ele !== point.ele
    );
  });

const calculateDurationMinutes = (points: GpxPoint[]) => {
  const timestamps = points
    .map((point) => point.time?.getTime() ?? null)
    .filter((value): value is number => value !== null);

  if (timestamps.length < 2) {
    return null;
  }

  const durationMs = timestamps[timestamps.length - 1] - timestamps[0];
  return durationMs > 0 ? Math.round(durationMs / 60000) : null;
};

const calculateElevationChange = (points: GpxPoint[]) => {
  let gain = 0;
  let loss = 0;
  let previousElevation: number | null = null;

  for (const point of points) {
    if (point.ele === null) {
      continue;
    }

    if (previousElevation !== null) {
      const delta = point.ele - previousElevation;
      if (delta > 0) {
        gain += delta;
      } else if (delta < 0) {
        loss += Math.abs(delta);
      }
    }

    previousElevation = point.ele;
  }

  return {
    elevationGain: gain > 0 ? Math.round(gain) : null,
    elevationLoss: loss > 0 ? Math.round(loss) : null,
  };
};

const parseGpx = (xml: string): ParsedGpx | null => {
  const metadataBlock = getAllBlocks(xml, 'metadata')[0] ?? '';
  const trackBlocks = getAllBlocks(xml, 'trk');
  const routeBlocks = getAllBlocks(xml, 'rte');
  const trackPoints = cleanConsecutiveDuplicates(
    trackBlocks.flatMap((trackBlock) => getAllBlocks(trackBlock, 'trkseg').flatMap((segment) => parsePoints(segment, 'trkpt')))
  );
  const routePoints = cleanConsecutiveDuplicates(routeBlocks.flatMap((routeBlock) => parsePoints(routeBlock, 'rtept')));
  const points = trackPoints.length > 1 ? trackPoints : routePoints;

  if (points.length < 2) {
    return null;
  }

  let distanceKm = 0;
  const elevationProfile = clampProfilePoints(
    points.map((point, index) => {
      if (index > 0) {
        distanceKm += distanceBetweenPointsKm(points[index - 1], point);
      }

      return {
        distance_km: round(distanceKm, 2),
        elevation: point.ele === null ? null : round(point.ele, 1),
      };
    })
  );

  const { elevationGain, elevationLoss } = calculateElevationChange(points);
  const firstTrack = trackBlocks[0] ?? '';
  const firstRoute = routeBlocks[0] ?? '';
  const waypoints = parseWaypoints(xml);

  return {
    title: pickFirstNonEmpty(
      getTagText(firstTrack, 'name'),
      getTagText(firstRoute, 'name'),
      getTagText(metadataBlock, 'name')
    ),
    description: pickFirstNonEmpty(
      getTagText(firstTrack, 'desc'),
      getTagText(firstRoute, 'desc'),
      getTagText(metadataBlock, 'desc')
    ),
    distanceKm: round(distanceKm, 2),
    durationMinutes: calculateDurationMinutes(points),
    elevationGain,
    elevationLoss,
    routeGeometry: {
      type: 'LineString',
      coordinates: points.map((point) =>
        point.ele === null
          ? [round(point.lon, 6), round(point.lat, 6)]
          : [round(point.lon, 6), round(point.lat, 6), round(point.ele, 1)]
      ),
    },
    elevationProfile,
    start: {
      latitude: points[0].lat,
      longitude: points[0].lon,
    },
    end: {
      latitude: points[points.length - 1].lat,
      longitude: points[points.length - 1].lon,
    },
    waypoints: waypoints.map((waypoint) => ({
      title: waypoint.name ?? undefined,
      description: pickFirstNonEmpty(waypoint.desc, waypoint.cmt)
        ? toBlocks(pickFirstNonEmpty(waypoint.desc, waypoint.cmt) as string)
        : undefined,
      latitude: round(waypoint.lat, 6),
      longitude: round(waypoint.lon, 6),
    })),
  };
};

export const buildRouteAutofill = async (route: RouteEntity, strapi: Core.Strapi) => {
  const startLocations = Array.isArray(route.route_start_locations)
    ? route.route_start_locations
    : [];

  if (startLocations.length === 0) {
    return null;
  }

  if (!startLocations.some((startLocation) => startLocation.read_out_gpx === true)) {
    return null;
  }

  const nextStartLocations: RouteStartLocation[] = [];
  const parsedEntries: ParsedGpx[] = [];

  for (const startLocation of startLocations) {
    if (startLocation.read_out_gpx !== true) {
      nextStartLocations.push(startLocation);
      continue;
    }

    const gpxXml = await readGpxFile(startLocation.gpx_file);

    if (!gpxXml) {
      nextStartLocations.push({
        ...startLocation,
        read_out_gpx: false,
      });
      continue;
    }

    const parsed = parseGpx(gpxXml);

    if (!parsed) {
      nextStartLocations.push({
        ...startLocation,
        read_out_gpx: false,
      });
      continue;
    }

    parsedEntries.push(parsed);
    nextStartLocations.push({
      ...startLocation,
      name: asText(startLocation.name) || parsed.title || startLocation.name,
      description:
        asText(startLocation.description) || !parsed.description
          ? startLocation.description
          : parsed.description,
      address: buildAddress(startLocation.address, parsed.start.latitude, parsed.start.longitude),
      distance_km: parsed.distanceKm,
      // GPX zonder tijden of hoogtes (bv. gemaakt met de knooppuntenplanner):
      // bestaande waarden behouden i.p.v. ze leeg te maken.
      duration_minutes: parsed.durationMinutes ?? startLocation.duration_minutes ?? null,
      elevation_gain: parsed.elevationGain ?? startLocation.elevation_gain ?? null,
      elevation_loss: parsed.elevationLoss ?? startLocation.elevation_loss ?? null,
      route_geometry: parsed.routeGeometry,
      elevation_profile: parsed.elevationProfile,
      // Nieuwe GPX = ander spoor: verhard-percentage leegmaken, de site
      // berekent het opnieuw via OpenStreetMap bij het eerste bezoek.
      surface_percentage_hard: null,
      read_out_gpx: false,
    });
  }

  if (parsedEntries.length === 0) {
    return null;
  }

  const primary = parsedEntries[0];
  const nextEndLocations = Array.isArray(route.route_end_locations)
    ? route.route_end_locations
    : [];

  const mergedEndLocations =
    nextEndLocations.length > 0
      ? nextEndLocations.map((endLocation, index) =>
          index === 0
            ? {
                ...endLocation,
                name: asText(endLocation.name) || primary.title || endLocation.name,
                description:
                  asText(endLocation.description) || !primary.description
                    ? endLocation.description
                    : primary.description,
                address: buildAddress(endLocation.address, primary.end.latitude, primary.end.longitude),
              }
            : endLocation
        )
      : [
          {
            name: primary.title ?? undefined,
            description: primary.description ?? undefined,
            address: buildAddress(null, primary.end.latitude, primary.end.longitude),
          },
        ];

  const resolvedRouteNodes = await findRouteNodesFromWaypoints(strapi, route, primary);
  const fallbackRouteNodes =
    resolvedRouteNodes.length === 0
      ? await findMatchedRouteNodes(strapi, route, primary)
      : [];
  const routeNodes = resolvedRouteNodes.length > 0 ? resolvedRouteNodes : fallbackRouteNodes;

  return {
    title: asText(route.title) || primary.title || route.title,
    excerpt:
      asText(route.excerpt) || !primary.description ? route.excerpt : primary.description,
    route_geometry: primary.routeGeometry,
    route_start_locations: nextStartLocations,
    route_end_locations: mergedEndLocations,
    ...(routeNodes.length > 0 ? { route_nodes: routeNodes } : {}),
  };
};
