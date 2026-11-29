import crypto from 'crypto';
import type { FlightItinerary, FlightOffer, FlightSegment, WatchedRoute } from '../src/types/flight.ts';

const VALID_ACTOR_ID_PATTERN = /^[a-zA-Z0-9_-]+~[a-zA-Z0-9_-]+$/;
const APIFY_ORIGIN = 'https://api.apify.com';

export interface ApifyScanRouteResult {
  offers: FlightOffer[];
  departureDate: string;
  returnDate?: string;
}

export class ApifyConfigError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'ApifyConfigError';
  }
}

export function validateActorId(actorId: string): string {
  const normalized = actorId.trim().replace('/', '~');
  if (!VALID_ACTOR_ID_PATTERN.test(normalized)) {
    throw new ApifyConfigError(
      'INVALID_ACTOR_ID',
      'Apify actor ID must follow the format "owner~actor-name" (e.g., kuezi~flight-offers-api).'
    );
  }
  return normalized;
}

export function resolveRouteDates(route: WatchedRoute, referenceDate = new Date()): {
  departureDate: string;
  returnDate?: string;
} {
  const todayIso = referenceDate.toISOString().slice(0, 10);

  if (route.fixedDepartureDate && route.fixedDepartureDate >= todayIso) {
    return {
      departureDate: route.fixedDepartureDate,
      returnDate:
        route.tripType === 'round-trip' && route.fixedReturnDate && route.fixedReturnDate > route.fixedDepartureDate
          ? route.fixedReturnDate
          : route.tripType === 'round-trip'
          ? addDaysIso(route.fixedDepartureDate, Math.max(1, route.tripLengthDays || 3))
          : undefined,
    };
  }

  const dep = new Date(referenceDate.getTime());
  dep.setUTCDate(dep.getUTCDate() + Math.max(1, route.daysAhead || 21));
  const departureDate = dep.toISOString().slice(0, 10);

  if (route.tripType === 'round-trip') {
    const ret = new Date(dep.getTime());
    ret.setUTCDate(ret.getUTCDate() + Math.max(1, route.tripLengthDays || 4));
    return {
      departureDate,
      returnDate: ret.toISOString().slice(0, 10),
    };
  }

  return { departureDate };
}

function addDaysIso(isoDate: string, days: number): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function parseIsoDuration(duration?: unknown): string {
  if (typeof duration !== 'string' || !duration.trim()) {
    return '—';
  }
  const match = duration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  if (!match) {
    return duration;
  }
  const hours = match[1] ? `${match[1]}h` : '';
  const mins = match[2] ? `${match[2]}m` : '';
  return [hours, mins].filter(Boolean).join(' ') || duration;
}

function extractRawOffers(payload: unknown): Record<string, unknown>[] {
  if (!Array.isArray(payload)) {
    if (payload && typeof payload === 'object') {
      const obj = payload as Record<string, unknown>;
      if (Array.isArray(obj.data)) {
        return obj.data.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
      }
      if (Array.isArray(obj.offers)) {
        return obj.offers.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
      }
    }
    return [];
  }

  const flattened: Record<string, unknown>[] = [];
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (Array.isArray(record.data)) {
      for (const nested of record.data) {
        if (nested && typeof nested === 'object') {
          flattened.push(nested as Record<string, unknown>);
        }
      }
    } else if (record.error && !record.price && !record.itineraries) {
      throw new Error(String(record.error));
    } else {
      flattened.push(record);
    }
  }
  return flattened;
}

function normalizeOffer(
  raw: Record<string, unknown>,
  route: WatchedRoute,
  scanId: string,
  scannedAt: string,
  departureDate: string,
  returnDate?: string
): FlightOffer | null {
  const priceObj = (raw.price && typeof raw.price === 'object' ? raw.price : {}) as Record<string, unknown>;
  const rawTotal =
    priceObj.grandTotal ??
    priceObj.total ??
    raw.priceTotal ??
    raw.totalPrice ??
    (typeof raw.price === 'number' || typeof raw.price === 'string' ? raw.price : undefined);

  const numericPrice = typeof rawTotal === 'number' ? rawTotal : Number.parseFloat(String(rawTotal ?? ''));
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return null;
  }

  const currency =
    typeof priceObj.currency === 'string' && priceObj.currency.trim()
      ? priceObj.currency.toUpperCase()
      : 'EUR';

  const rawItineraries = Array.isArray(raw.itineraries) ? raw.itineraries : [];
  const itineraries: FlightItinerary[] = rawItineraries
    .map((itinRaw, idx): FlightItinerary | null => {
      if (!itinRaw || typeof itinRaw !== 'object') return null;
      const itin = itinRaw as Record<string, unknown>;
      const rawSegments = Array.isArray(itin.segments) ? itin.segments : [];
      const segments: FlightSegment[] = rawSegments
        .map((segRaw): FlightSegment | null => {
          if (!segRaw || typeof segRaw !== 'object') return null;
          const seg = segRaw as Record<string, unknown>;
          const dep = (seg.departure && typeof seg.departure === 'object' ? seg.departure : {}) as Record<
            string,
            unknown
          >;
          const arr = (seg.arrival && typeof seg.arrival === 'object' ? seg.arrival : {}) as Record<string, unknown>;
          const aircraft = (seg.aircraft && typeof seg.aircraft === 'object' ? seg.aircraft : {}) as Record<
            string,
            unknown
          >;
          return {
            departureIata: String(dep.iataCode ?? (idx === 0 ? 'DUB' : route.destinationCode)),
            departureAt: String(dep.at ?? `${departureDate}T00:00:00`),
            arrivalIata: String(arr.iataCode ?? (idx === 0 ? route.destinationCode : 'DUB')),
            arrivalAt: String(arr.at ?? `${departureDate}T00:00:00`),
            carrierCode: String(seg.carrierCode ?? 'EI'),
            flightNumber: `${String(seg.carrierCode ?? '')}${String(seg.number ?? '')}`.trim() || '—',
            duration: parseIsoDuration(seg.duration),
            aircraftCode: aircraft.code ? String(aircraft.code) : undefined,
          };
        })
        .filter((s): s is FlightSegment => s !== null);

      return {
        direction: idx === 0 ? 'outbound' : 'return',
        duration: parseIsoDuration(itin.duration),
        stops: Math.max(0, segments.length - 1),
        segments,
      };
    })
    .filter((i): i is FlightItinerary => i !== null);

  const carrierSet = new Set<string>();
  if (Array.isArray(raw.validatingAirlineCodes)) {
    for (const code of raw.validatingAirlineCodes) {
      if (typeof code === 'string' && code.trim()) {
        carrierSet.add(code.trim().toUpperCase());
      }
    }
  }
  for (const itin of itineraries) {
    for (const seg of itin.segments) {
      if (seg.carrierCode) {
        carrierSet.add(seg.carrierCode.toUpperCase());
      }
    }
  }

  const carrierCodes = carrierSet.size > 0 ? Array.from(carrierSet) : ['N/A'];
  const outbound = itineraries[0];
  const inbound = itineraries[1];
  const outboundStops = outbound ? outbound.stops : 0;

  if (route.nonStopOnly && outboundStops > 0) {
    return null;
  }

  const roundedTotal = Math.round(numericPrice * 100) / 100;
  const belowThreshold = roundedTotal <= route.maxPriceEur;
  const savingsEur = Math.max(0, Math.round((route.maxPriceEur - roundedTotal) * 100) / 100);

  const bookableSeats =
    typeof raw.numberOfBookableSeats === 'number' && Number.isFinite(raw.numberOfBookableSeats)
      ? raw.numberOfBookableSeats
      : undefined;

  return {
    id: `offer-${scanId}-${route.destinationCode}-${raw.id ? String(raw.id) : crypto.randomBytes(3).toString('hex')}`,
    routeId: route.id,
    scanId,
    scannedAt,
    originCode: 'DUB',
    destinationCode: route.destinationCode,
    destinationCity: route.destinationCity,
    adults: 1,
    tripType: route.tripType,
    departureDate,
    returnDate,
    priceTotal: roundedTotal,
    currency,
    targetMaxEur: route.maxPriceEur,
    belowThreshold,
    savingsEur,
    carrierCodes,
    primaryCarrier: carrierCodes[0],
    outboundStops,
    outboundDuration: outbound?.duration ?? '—',
    returnDuration: inbound?.duration,
    bookableSeats,
    itineraries,
    source: typeof raw.source === 'string' ? raw.source : 'Amadeus Self-Service (Apify)',
  };
}

export async function scanRouteWithApify(
  route: WatchedRoute,
  options: {
    actorId: string;
    maxOffers: number;
    scanId: string;
  }
): Promise<ApifyScanRouteResult> {
  const token = process.env.APIFY_API_TOKEN?.trim();
  if (!token) {
    throw new ApifyConfigError(
      'APIFY_TOKEN_MISSING',
      'APIFY_API_TOKEN is not configured on the server. Add it in Settings > Secrets to run live Dublin flight scans.'
    );
  }

  const safeActorId = validateActorId(options.actorId);
  const { departureDate, returnDate } = resolveRouteDates(route);

  const inputPayload: Record<string, unknown> = {
    endpoint: 'flight-offers',
    originLocationCode: 'DUB',
    destinationLocationCode: route.destinationCode.toUpperCase(),
    departureDate,
    adults: 1,
    currencyCode: 'EUR',
    nonStop: route.nonStopOnly,
    max: Math.min(Math.max(options.maxOffers, 1), 20),
    proxyConfiguration: {
      useApifyProxy: true,
    },
  };

  if (route.tripType === 'round-trip' && returnDate) {
    inputPayload.returnDate = returnDate;
  }

  const endpointUrl = `${APIFY_ORIGIN}/v2/actors/${encodeURIComponent(safeActorId)}/run-sync-get-dataset-items?timeout=90&memory=256`;

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), 95_000);

  let response: Response;
  try {
    response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(inputPayload),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    const message = err instanceof Error ? err.message : 'Network error calling Apify API';
    throw new Error(`Apify request failed for DUB → ${route.destinationCode}: ${message}`);
  } finally {
    clearTimeout(timeoutHandle);
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        errorDetail = `${response.status}: ${errBody.error.message}`;
      }
    } catch {
      // Ignore JSON parse failure on upstream error body
    }

    if (response.status === 401 || response.status === 403) {
      throw new ApifyConfigError(
        'APIFY_AUTH_FAILED',
        `Apify authentication failed (${errorDetail}). Verify APIFY_API_TOKEN in Settings > Secrets.`
      );
    }

    throw new Error(`Apify Amadeus actor failed for DUB → ${route.destinationCode} (${errorDetail}).`);
  }

  const jsonPayload: unknown = await response.json();
  const rawOffers = extractRawOffers(jsonPayload);
  const scannedAt = new Date().toISOString();

  const normalizedOffers = rawOffers
    .map((raw) => normalizeOffer(raw, route, options.scanId, scannedAt, departureDate, returnDate))
    .filter((offer): offer is FlightOffer => offer !== null)
    .sort((a, b) => a.priceTotal - b.priceTotal);

  return {
    offers: normalizedOffers,
    departureDate,
    returnDate,
  };
}
