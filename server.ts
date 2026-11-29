import 'dotenv/config';
import express from 'express';
import path from 'path';
import cron, { type ScheduledTask } from 'node-cron';
import { createServer as createViteServer } from 'vite';
import {
  createAlertId,
  createRouteId,
  createScanId,
  loadStore,
  saveStore,
} from './server/store.ts';
import {
  ApifyConfigError,
  scanRouteWithApify,
  validateActorId,
} from './server/apifyAmadeus.ts';
import {
  analyzeScanOffersWithGemini,
  runFlightAgentCommand,
} from './server/geminiAgent.ts';
import type {
  AppStatePayload,
  DailyScheduleConfig,
  FlightAlert,
  FlightOffer,
  ScanRouteOutcome,
  ScanRun,
  TripType,
  WatchedRoute,
} from './src/types/flight.ts';

const PORT = Number(process.env.PORT) || 3000;
const IATA_REGEX = /^[A-Z]{3}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ALLOWED_TIMEZONES = new Set([
  'Europe/Dublin',
  'UTC',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
]);

let cronTask: ScheduledTask | null = null;
let isScanning = false;
let activeScanRoute: string | null = null;

function computeNextRunAt(config: DailyScheduleConfig): string | null {
  if (!config.enabled) {
    return null;
  }

  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: config.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    const parts = Object.fromEntries(
      formatter.formatToParts(now).map((p) => [p.type, p.value])
    );

    const currentHour = Number(parts.hour);
    const currentMinute = Number(parts.minute);
    const minutesNow = currentHour * 60 + currentMinute;
    const targetMinutes = config.hour * 60 + config.minute;

    let deltaMinutes = targetMinutes - minutesNow;
    if (deltaMinutes <= 0) {
      deltaMinutes += 24 * 60;
    }

    const nextDate = new Date(now.getTime() + deltaMinutes * 60_000);
    nextDate.setSeconds(0, 0);
    return nextDate.toISOString();
  } catch {
    return null;
  }
}

function scheduleDailyScanner(): void {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }

  const store = loadStore();
  const { enabled, hour, minute, timezone } = store.schedule;
  if (!enabled) {
    return;
  }

  const expression = `${minute} ${hour} * * *`;
  cronTask = cron.schedule(
    expression,
    () => {
      void executeFlightScan({ trigger: 'scheduled' });
    },
    {
      timezone: ALLOWED_TIMEZONES.has(timezone) ? timezone : 'Europe/Dublin',
    }
  );
}

async function executeFlightScan(options: {
  trigger: 'scheduled' | 'manual' | 'single-route';
  routeId?: string;
}): Promise<{
  scanRun: ScanRun;
  newAlerts: FlightAlert[];
}> {
  if (isScanning) {
    throw new Error('A Dublin flight scan is already in progress.');
  }

  const store = loadStore();
  const targetRoutes = options.routeId
    ? store.routes.filter((r) => r.id === options.routeId)
    : store.routes.filter((r) => r.active);

  if (targetRoutes.length === 0) {
    throw new Error(
      options.routeId
        ? 'Selected route was not found.'
        : 'No active watched routes enabled. Activate at least one destination from Dublin.'
    );
  }

  isScanning = true;
  const startedAt = new Date();
  const scanId = createScanId();
  const routeOutcomes: ScanRouteOutcome[] = [];
  const scannedOffers: FlightOffer[] = [];
  const newAlerts: FlightAlert[] = [];
  let fatalConfigError: ApifyConfigError | null = null;

  try {
    for (const route of targetRoutes) {
      activeScanRoute = `DUB → ${route.destinationCode}`;
      try {
        const result = await scanRouteWithApify(route, {
          actorId: store.schedule.actorId,
          maxOffers: store.schedule.maxOffersPerRoute,
          scanId,
        });

        scannedOffers.push(...result.offers);
        const routeAlerts = result.offers.filter((o) => o.belowThreshold);
        routeOutcomes.push({
          routeId: route.id,
          destinationCode: route.destinationCode,
          destinationCity: route.destinationCity,
          departureDate: result.departureDate,
          returnDate: result.returnDate,
          offersFound: result.offers.length,
          lowestPriceEur: result.offers.length > 0 ? result.offers[0].priceTotal : null,
          alertsTriggered: routeAlerts.length,
        });
      } catch (err) {
        if (err instanceof ApifyConfigError) {
          fatalConfigError = err;
          routeOutcomes.push({
            routeId: route.id,
            destinationCode: route.destinationCode,
            destinationCity: route.destinationCity,
            departureDate: route.fixedDepartureDate ?? '—',
            offersFound: 0,
            lowestPriceEur: null,
            alertsTriggered: 0,
            error: err.message,
          });
          break;
        }

        routeOutcomes.push({
          routeId: route.id,
          destinationCode: route.destinationCode,
          destinationCity: route.destinationCity,
          departureDate: route.fixedDepartureDate ?? '—',
          offersFound: 0,
          lowestPriceEur: null,
          alertsTriggered: 0,
          error: err instanceof Error ? err.message : 'Route scan failed',
        });
      }
    }

    if (fatalConfigError) {
      const completedAt = new Date();
      const failedRun: ScanRun = {
        id: scanId,
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        durationMs: completedAt.getTime() - startedAt.getTime(),
        trigger: options.trigger,
        status: 'failed',
        routesScanned: routeOutcomes.length,
        totalOffersFound: 0,
        alertsTriggered: 0,
        lowestFareEur: null,
        errorMessage: fatalConfigError.message,
        routeOutcomes,
      };
      store.scanRuns = [failedRun, ...store.scanRuns].slice(0, 30);
      saveStore(store);
      throw fatalConfigError;
    }

    activeScanRoute = 'AI Agent Analysis';
    let briefing = store.latestBriefing;
    if (scannedOffers.length > 0) {
      try {
        const analysis = await analyzeScanOffersWithGemini({
          scanId,
          offers: scannedOffers,
          routes: targetRoutes,
        });
        if (analysis) {
          briefing = analysis.briefing;
          for (const offer of scannedOffers) {
            const assessment = analysis.assessmentsByOfferId[offer.id];
            if (assessment) {
              offer.aiRecommendation = assessment.recommendation;
              offer.aiValueNote = assessment.valueNote;
            }
          }
        }
      } catch (err) {
        console.error('Gemini deal analysis skipped due to upstream error:', err);
      }
    }

    for (const offer of scannedOffers) {
      if (offer.belowThreshold) {
        newAlerts.push({
          id: createAlertId(),
          offerId: offer.id,
          routeId: offer.routeId,
          scanId,
          createdAt: new Date().toISOString(),
          destinationCode: offer.destinationCode,
          destinationCity: offer.destinationCity,
          departureDate: offer.departureDate,
          returnDate: offer.returnDate,
          tripType: offer.tripType,
          priceTotal: offer.priceTotal,
          currency: offer.currency,
          targetMaxEur: offer.targetMaxEur,
          savingsEur: offer.savingsEur,
          primaryCarrier: offer.primaryCarrier,
          outboundStops: offer.outboundStops,
          outboundDuration: offer.outboundDuration,
          aiNote:
            offer.aiValueNote ||
            `€${offer.savingsEur.toFixed(0)} below your €${offer.targetMaxEur} DUB target fare for 1 adult.`,
          read: false,
        });
      }
    }

    const scannedRouteIds = new Set(targetRoutes.map((r) => r.id));
    const retainedOffers = store.offers.filter((o) => !scannedRouteIds.has(o.routeId));
    const mergedOffers = [...scannedOffers, ...retainedOffers]
      .sort((a, b) => a.priceTotal - b.priceTotal)
      .slice(0, 120);

    const errorCount = routeOutcomes.filter((r) => Boolean(r.error)).length;
    const status: ScanRun['status'] =
      errorCount === 0
        ? 'completed'
        : errorCount === routeOutcomes.length
        ? 'failed'
        : 'partial';

    const completedAt = new Date();
    const lowestFareEur =
      scannedOffers.length > 0 ? Math.min(...scannedOffers.map((o) => o.priceTotal)) : null;

    const scanRun: ScanRun = {
      id: scanId,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - startedAt.getTime(),
      trigger: options.trigger,
      status,
      routesScanned: targetRoutes.length,
      totalOffersFound: scannedOffers.length,
      alertsTriggered: newAlerts.length,
      lowestFareEur,
      errorMessage:
        status === 'failed'
          ? routeOutcomes.map((r) => r.error).filter(Boolean)[0]
          : undefined,
      routeOutcomes,
    };

    store.offers = mergedOffers;
    store.alerts = [...newAlerts, ...store.alerts].slice(0, 100);
    store.scanRuns = [scanRun, ...store.scanRuns].slice(0, 30);
    store.latestBriefing = briefing;
    saveStore(store);

    return { scanRun, newAlerts };
  } finally {
    isScanning = false;
    activeScanRoute = null;
  }
}

function buildStatePayload(): AppStatePayload {
  const store = loadStore();
  return {
    origin: {
      code: 'DUB',
      name: 'Dublin Airport',
      country: 'Ireland',
    },
    passengers: {
      adults: 1,
    },
    integrations: {
      apifyConfigured: Boolean(process.env.APIFY_API_TOKEN?.trim()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      actorId: store.schedule.actorId,
    },
    scheduler: {
      config: store.schedule,
      nextRunAt: computeNextRunAt(store.schedule),
      isScanning,
      activeScanRoute,
    },
    routes: store.routes,
    offers: store.offers,
    alerts: store.alerts,
    scanRuns: store.scanRuns,
    latestBriefing: store.latestBriefing,
  };
}

function validateRouteBody(body: Record<string, unknown>): Omit<WatchedRoute, 'id' | 'createdAt'> {
  const destinationCode = String(body.destinationCode ?? '').trim().toUpperCase();
  if (!IATA_REGEX.test(destinationCode) || destinationCode === 'DUB') {
    throw new Error('Destination must be a valid 3-letter IATA airport code other than DUB.');
  }

  const destinationCity = String(body.destinationCity ?? destinationCode).trim().slice(0, 64);
  const country = String(body.country ?? '').trim().slice(0, 64);
  const maxPriceEur = Number(body.maxPriceEur);
  if (!Number.isFinite(maxPriceEur) || maxPriceEur < 10 || maxPriceEur > 5000) {
    throw new Error('Target max price must be between €10 and €5,000.');
  }

  const tripType: TripType = body.tripType === 'one-way' ? 'one-way' : 'round-trip';
  const daysAhead = Math.min(Math.max(Math.round(Number(body.daysAhead ?? 21)), 1), 330);
  const tripLengthDays = Math.min(Math.max(Math.round(Number(body.tripLengthDays ?? 4)), 1), 60);

  const fixedDepartureDate =
    typeof body.fixedDepartureDate === 'string' && ISO_DATE_REGEX.test(body.fixedDepartureDate)
      ? body.fixedDepartureDate
      : undefined;
  const fixedReturnDate =
    tripType === 'round-trip' &&
    typeof body.fixedReturnDate === 'string' &&
    ISO_DATE_REGEX.test(body.fixedReturnDate)
      ? body.fixedReturnDate
      : undefined;

  return {
    destinationCode,
    destinationCity: destinationCity || destinationCode,
    country,
    maxPriceEur: Math.round(maxPriceEur),
    tripType,
    daysAhead,
    tripLengthDays,
    fixedDepartureDate,
    fixedReturnDate,
    nonStopOnly: Boolean(body.nonStopOnly),
    active: body.active !== undefined ? Boolean(body.active) : true,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Initialize daily cron scheduler from persisted store
  scheduleDailyScanner();

  app.get('/api/state', (_req, res) => {
    res.json(buildStatePayload());
  });

  app.post('/api/routes', (req, res) => {
    try {
      const validated = validateRouteBody((req.body ?? {}) as Record<string, unknown>);
      const store = loadStore();
      const newRoute: WatchedRoute = {
        ...validated,
        id: createRouteId(validated.destinationCode),
        createdAt: new Date().toISOString(),
      };
      store.routes = [newRoute, ...store.routes];
      saveStore(store);
      res.status(201).json({ route: newRoute, state: buildStatePayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid route data' });
    }
  });

  app.patch('/api/routes/:id', (req, res) => {
    const store = loadStore();
    const index = store.routes.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Watched route not found.' });
      return;
    }

    try {
      const existing = store.routes[index];
      const merged = validateRouteBody({
        ...existing,
        ...((req.body ?? {}) as Record<string, unknown>),
      });
      store.routes[index] = {
        ...existing,
        ...merged,
      };
      saveStore(store);
      res.json({ route: store.routes[index], state: buildStatePayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid route update' });
    }
  });

  app.delete('/api/routes/:id', (req, res) => {
    const store = loadStore();
    const before = store.routes.length;
    store.routes = store.routes.filter((r) => r.id !== req.params.id);
    if (store.routes.length === before) {
      res.status(404).json({ error: 'Watched route not found.' });
      return;
    }
    store.offers = store.offers.filter((o) => o.routeId !== req.params.id);
    saveStore(store);
    res.json({ state: buildStatePayload() });
  });

  app.patch('/api/schedule', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const store = loadStore();
      const nextConfig: DailyScheduleConfig = { ...store.schedule };

      if (typeof body.enabled === 'boolean') {
        nextConfig.enabled = body.enabled;
      }
      if (body.hour !== undefined) {
        const hour = Math.round(Number(body.hour));
        if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
          throw new Error('Schedule hour must be between 0 and 23.');
        }
        nextConfig.hour = hour;
      }
      if (body.minute !== undefined) {
        const minute = Math.round(Number(body.minute));
        if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
          throw new Error('Schedule minute must be between 0 and 59.');
        }
        nextConfig.minute = minute;
      }
      if (typeof body.timezone === 'string') {
        if (!ALLOWED_TIMEZONES.has(body.timezone)) {
          throw new Error('Unsupported timezone selection.');
        }
        nextConfig.timezone = body.timezone;
      }
      if (typeof body.actorId === 'string' && body.actorId.trim()) {
        nextConfig.actorId = validateActorId(body.actorId);
      }
      if (body.maxOffersPerRoute !== undefined) {
        const maxOffers = Math.round(Number(body.maxOffersPerRoute));
        if (!Number.isInteger(maxOffers) || maxOffers < 1 || maxOffers > 15) {
          throw new Error('Max offers per route must be between 1 and 15.');
        }
        nextConfig.maxOffersPerRoute = maxOffers;
      }

      store.schedule = nextConfig;
      saveStore(store);
      scheduleDailyScanner();
      res.json({ state: buildStatePayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid schedule settings' });
    }
  });

  app.post('/api/scan/run', async (req, res) => {
    const body = (req.body ?? {}) as { routeId?: string };
    const routeId = typeof body.routeId === 'string' && body.routeId.trim() ? body.routeId.trim() : undefined;

    try {
      const result = await executeFlightScan({
        trigger: routeId ? 'single-route' : 'manual',
        routeId,
      });
      res.json({
        scanRun: result.scanRun,
        newAlerts: result.newAlerts,
        state: buildStatePayload(),
      });
    } catch (err) {
      if (err instanceof ApifyConfigError) {
        res.status(err.code === 'APIFY_TOKEN_MISSING' ? 400 : 502).json({
          code: err.code,
          error: err.message,
          state: buildStatePayload(),
        });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Flight scan failed.',
        state: buildStatePayload(),
      });
    }
  });

  app.post('/api/alerts/read-all', (_req, res) => {
    const store = loadStore();
    store.alerts = store.alerts.map((a) => ({ ...a, read: true }));
    saveStore(store);
    res.json({ state: buildStatePayload() });
  });

  app.patch('/api/alerts/:id/read', (req, res) => {
    const store = loadStore();
    const alert = store.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    alert.read = true;
    saveStore(store);
    res.json({ state: buildStatePayload() });
  });

  app.delete('/api/alerts/:id', (req, res) => {
    const store = loadStore();
    store.alerts = store.alerts.filter((a) => a.id !== req.params.id);
    saveStore(store);
    res.json({ state: buildStatePayload() });
  });

  app.post('/api/agent/command', async (req, res) => {
    const instruction = String((req.body as { instruction?: string })?.instruction ?? '').trim();
    if (!instruction || instruction.length > 600) {
      res.status(400).json({ error: 'Enter an instruction between 1 and 600 characters.' });
      return;
    }

    try {
      const store = loadStore();
      const action = await runFlightAgentCommand({
        instruction,
        routes: store.routes,
        offers: store.offers,
        alerts: store.alerts,
        schedule: store.schedule,
      });

      const addedRoutes: WatchedRoute[] = [];
      for (const candidate of action.routesToAdd) {
        try {
          const validated = validateRouteBody(candidate as unknown as Record<string, unknown>);
          const exists = store.routes.some(
            (r) => r.destinationCode === validated.destinationCode && r.tripType === validated.tripType
          );
          if (!exists) {
            const created: WatchedRoute = {
              ...validated,
              id: createRouteId(validated.destinationCode),
              createdAt: new Date().toISOString(),
            };
            store.routes = [created, ...store.routes];
            addedRoutes.push(created);
          }
        } catch {
          // Skip invalid candidate IATA entries safely
        }
      }

      let updatedSchedule: DailyScheduleConfig | undefined;
      if (action.scheduleUpdate) {
        const next = { ...store.schedule };
        let changed = false;
        if (typeof action.scheduleUpdate.enabled === 'boolean') {
          next.enabled = action.scheduleUpdate.enabled;
          changed = true;
        }
        if (
          typeof action.scheduleUpdate.hour === 'number' &&
          action.scheduleUpdate.hour >= 0 &&
          action.scheduleUpdate.hour <= 23
        ) {
          next.hour = Math.round(action.scheduleUpdate.hour);
          changed = true;
        }
        if (
          typeof action.scheduleUpdate.minute === 'number' &&
          action.scheduleUpdate.minute >= 0 &&
          action.scheduleUpdate.minute <= 59
        ) {
          next.minute = Math.round(action.scheduleUpdate.minute);
          changed = true;
        }
        if (changed) {
          store.schedule = next;
          updatedSchedule = next;
          scheduleDailyScanner();
        }
      }

      if (addedRoutes.length > 0 || updatedSchedule) {
        saveStore(store);
      }

      res.json({
        reply: action.reply,
        addedRoutes,
        updatedSchedule,
        state: buildStatePayload(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI agent request failed.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DUB Farewatch server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DUB Farewatch server:', err);
  process.exit(1);
});
