import { useState } from 'react';
import { Plane } from 'lucide-react';
import type { AgentBriefing, DailyScheduleConfig, FlightAlert, FlightOffer, WatchedRoute } from '../types/flight';
import { formatDateTime } from '../data/airports';

const HERO_IMAGE_PATH = '/src/assets/images/dublin_airport_dawn_1795976465284.jpg';

interface BriefingBannerProps {
  briefing: AgentBriefing | null;
  offers: FlightOffer[];
  alerts: FlightAlert[];
  routes: WatchedRoute[];
  schedule: DailyScheduleConfig;
  nextRunAt: string | null;
  lastScanAt?: string;
}

export function BriefingBanner({
  briefing,
  offers,
  alerts,
  routes,
  schedule,
  nextRunAt,
  lastScanAt,
}: BriefingBannerProps) {
  const [imageError, setImageError] = useState(false);

  const activeRoutesCount = routes.filter((r) => r.active).length;
  const unreadAlertsCount = alerts.filter((a) => !a.read).length;
  const lowestOffer = offers.length > 0 ? offers.reduce((min, cur) => (cur.priceTotal < min.priceTotal ? cur : min)) : null;

  const scheduleTimeLabel = schedule.enabled
    ? `${String(schedule.hour).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')} ${schedule.timezone.replace('Europe/', '')}`
    : 'Paused';

  return (
    <section className="space-y-6">
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
        {!imageError ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Dublin Airport morning tarmac and commercial jetbridge at dawn"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="h-52 sm:h-56 w-full object-cover object-center"
          />
        ) : (
          <div className="h-52 sm:h-56 w-full bg-gradient-to-br from-slate-900 via-slate-800 to-[#0F766E] flex items-center justify-end pr-12">
            <Plane className="w-24 h-24 text-white/15" aria-hidden="true" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/72 to-slate-950/35" />

        <div className="absolute inset-0 flex flex-col justify-between p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300 font-mono">
            <span>Dublin Airport (DUB)</span>
            <span aria-hidden="true">·</span>
            <span>1 Adult Fare Watch</span>
            <span aria-hidden="true">·</span>
            <span>Amadeus Self-Service via Apify</span>
            {lastScanAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Last scan {formatDateTime(lastScanAt)}</span>
              </>
            )}
          </div>

          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              {briefing ? briefing.headline : 'Daily Cheap Flight Monitor for Dublin Departures'}
            </h1>
            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-200 max-w-xl">
              {briefing
                ? briefing.briefing
                : 'Runs an automated daily search across your watched destinations from Dublin Airport for 1 adult and alerts you whenever fares drop under your target EUR price.'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Lowest 1-Adult Fare</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {lowestOffer ? `€${lowestOffer.priceTotal.toFixed(0)}` : '—'}
            </span>
            <span className="text-xs text-slate-500 truncate">
              {lowestOffer ? `DUB → ${lowestOffer.destinationCode} (${lowestOffer.destinationCity})` : 'Run a scan to populate'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Unread Deal Alerts</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-semibold font-mono tabular-nums ${
                unreadAlertsCount > 0 ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {unreadAlertsCount}
            </span>
            <span className="text-xs text-slate-500">
              {alerts.length > 0 ? `${alerts.length} total triggered` : 'Fires under target EUR'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Active DUB Routes</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {activeRoutesCount}
            </span>
            <span className="text-xs text-slate-500">of {routes.length} configured</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Next Daily Automated Run</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-lg font-semibold font-mono tabular-nums text-slate-900 truncate">
              {nextRunAt ? formatDateTime(nextRunAt) : 'Paused'}
            </span>
            <span className="text-xs text-slate-500 shrink-0">{scheduleTimeLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
