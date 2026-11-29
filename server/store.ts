import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AgentBriefing,
  DailyScheduleConfig,
  FlightAlert,
  FlightOffer,
  ScanRun,
  WatchedRoute,
} from '../src/types/flight.ts';

export interface PersistedStore {
  schedule: DailyScheduleConfig;
  routes: WatchedRoute[];
  offers: FlightOffer[];
  alerts: FlightAlert[];
  scanRuns: ScanRun[];
  latestBriefing: AgentBriefing | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'farewatch-store.json');

export const DEFAULT_ACTOR_ID =
  process.env.APIFY_FLIGHT_ACTOR_ID && /^[a-zA-Z0-9_-]+~[a-zA-Z0-9_-]+$/.test(process.env.APIFY_FLIGHT_ACTOR_ID)
    ? process.env.APIFY_FLIGHT_ACTOR_ID
    : 'kuezi~flight-offers-api';

function buildInitialRoutes(): WatchedRoute[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'route-dub-lis',
      destinationCode: 'LIS',
      destinationCity: 'Lisbon',
      country: 'Portugal',
      maxPriceEur: 95,
      tripType: 'round-trip',
      daysAhead: 21,
      tripLengthDays: 4,
      nonStopOnly: true,
      active: true,
      createdAt: now,
    },
    {
      id: 'route-dub-bcn',
      destinationCode: 'BCN',
      destinationCity: 'Barcelona',
      country: 'Spain',
      maxPriceEur: 85,
      tripType: 'round-trip',
      daysAhead: 24,
      tripLengthDays: 4,
      nonStopOnly: true,
      active: true,
      createdAt: now,
    },
    {
      id: 'route-dub-lhr',
      destinationCode: 'LHR',
      destinationCity: 'London Heathrow',
      country: 'United Kingdom',
      maxPriceEur: 60,
      tripType: 'one-way',
      daysAhead: 14,
      tripLengthDays: 3,
      nonStopOnly: true,
      active: true,
      createdAt: now,
    },
    {
      id: 'route-dub-ams',
      destinationCode: 'AMS',
      destinationCity: 'Amsterdam',
      country: 'Netherlands',
      maxPriceEur: 85,
      tripType: 'round-trip',
      daysAhead: 28,
      tripLengthDays: 3,
      nonStopOnly: true,
      active: true,
      createdAt: now,
    },
    {
      id: 'route-dub-fco',
      destinationCode: 'FCO',
      destinationCity: 'Rome Fiumicino',
      country: 'Italy',
      maxPriceEur: 110,
      tripType: 'round-trip',
      daysAhead: 30,
      tripLengthDays: 4,
      nonStopOnly: false,
      active: true,
      createdAt: now,
    },
    {
      id: 'route-dub-cdg',
      destinationCode: 'CDG',
      destinationCity: 'Paris Charles de Gaulle',
      country: 'France',
      maxPriceEur: 90,
      tripType: 'round-trip',
      daysAhead: 21,
      tripLengthDays: 3,
      nonStopOnly: true,
      active: false,
      createdAt: now,
    },
  ];
}

function buildDefaultStore(): PersistedStore {
  return {
    schedule: {
      enabled: true,
      hour: 7,
      minute: 30,
      timezone: 'Europe/Dublin',
      actorId: DEFAULT_ACTOR_ID,
      maxOffersPerRoute: 6,
      currencyCode: 'EUR',
    },
    routes: buildInitialRoutes(),
    offers: [],
    alerts: [],
    scanRuns: [],
    latestBriefing: null,
  };
}

let cachedStore: PersistedStore | null = null;

export function loadStore(): PersistedStore {
  if (cachedStore) {
    return cachedStore;
  }

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      const defaults = buildDefaultStore();
      cachedStore = {
        schedule: { ...defaults.schedule, ...(parsed.schedule ?? {}) },
        routes: Array.isArray(parsed.routes) ? parsed.routes : defaults.routes,
        offers: Array.isArray(parsed.offers) ? parsed.offers : [],
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        scanRuns: Array.isArray(parsed.scanRuns) ? parsed.scanRuns : [],
        latestBriefing: parsed.latestBriefing ?? null,
      };
      return cachedStore;
    }
  } catch (err) {
    console.error('Failed to read persisted farewatch store, initializing fresh store:', err);
  }

  cachedStore = buildDefaultStore();
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(store: PersistedStore): void {
  cachedStore = store;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempPath = path.resolve(DATA_DIR, `farewatch-store.${crypto.randomBytes(4).toString('hex')}.tmp`);
    fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tempPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist farewatch store:', err);
  }
}

export function createRouteId(destinationCode: string): string {
  return `route-dub-${destinationCode.toLowerCase()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function createScanId(): string {
  return `scan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
}

export function createAlertId(): string {
  return `alert-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}
