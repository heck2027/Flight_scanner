import { useState, type FormEvent } from 'react';
import { CalendarClock, Check, Play } from 'lucide-react';
import type { DailyScheduleConfig, ScanRun } from '../types/flight';
import { formatDateTime } from '../data/airports';

interface SchedulePanelProps {
  config: DailyScheduleConfig;
  nextRunAt: string | null;
  scanRuns: ScanRun[];
  isScanning: boolean;
  apifyConfigured: boolean;
  onUpdateSchedule: (patch: Partial<DailyScheduleConfig>) => Promise<void>;
  onRunScan: () => void;
}

export function SchedulePanel({
  config,
  nextRunAt,
  scanRuns,
  isScanning,
  apifyConfigured,
  onUpdateSchedule,
  onRunScan,
}: SchedulePanelProps) {
  const [enabled, setEnabled] = useState(config.enabled);
  const [timeValue, setTimeValue] = useState(
    `${String(config.hour).padStart(2, '0')}:${String(config.minute).padStart(2, '0')}`
  );
  const [timezone, setTimezone] = useState(config.timezone);
  const [actorId, setActorId] = useState(config.actorId);
  const [maxOffersPerRoute, setMaxOffersPerRoute] = useState(String(config.maxOffersPerRoute));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    const [hStr, mStr] = timeValue.split(':');
    const hour = Number(hStr);
    const minute = Number(mStr);
    const maxOffers = Number(maxOffersPerRoute);

    if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
      setError('Select a valid daily scan time.');
      return;
    }

    setSaving(true);
    try {
      await onUpdateSchedule({
        enabled,
        hour,
        minute,
        timezone,
        actorId: actorId.trim(),
        maxOffersPerRoute: Math.min(Math.max(Math.round(maxOffers) || 6, 1), 15),
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save daily schedule.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Automated Daily Scan Schedule</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Server-side cron runner queries Apify Amadeus Self-Service daily for 1 adult leaving DUB
              </p>
            </div>
          </div>

          <div className="text-right text-xs">
            <div className="text-slate-500">Next scheduled run</div>
            <div className="font-mono font-medium text-slate-900 tabular-nums mt-0.5">
              {nextRunAt ? formatDateTime(nextRunAt) : 'Daily automation paused'}
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="sched-time" className="block text-xs font-medium text-slate-700 mb-1.5">
                Daily Run Time
              </label>
              <input
                id="sched-time"
                type="time"
                value={timeValue}
                onChange={(e) => setTimeValue(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="sched-tz" className="block text-xs font-medium text-slate-700 mb-1.5">
                Timezone
              </label>
              <select
                id="sched-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                <option value="Europe/Dublin">Europe/Dublin (IST/GMT)</option>
                <option value="UTC">UTC</option>
                <option value="Europe/London">Europe/London</option>
                <option value="Europe/Paris">Europe/Paris</option>
                <option value="America/New_York">America/New_York</option>
              </select>
            </div>

            <div>
              <label htmlFor="sched-actor" className="block text-xs font-medium text-slate-700 mb-1.5">
                Apify Amadeus Actor ID
              </label>
              <input
                id="sched-actor"
                type="text"
                value={actorId}
                onChange={(e) => setActorId(e.target.value)}
                placeholder="kuezi~flight-offers-api"
                className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="sched-max" className="block text-xs font-medium text-slate-700 mb-1.5">
                Max Offers per Route
              </label>
              <input
                id="sched-max"
                type="number"
                min={1}
                max={15}
                value={maxOffersPerRoute}
                onChange={(e) => setMaxOffersPerRoute(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span>Enable automated daily Dublin Airport scan</span>
            </label>

            <div className="flex items-center gap-3">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Schedule saved
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-4 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700" role="alert">
              {error}
            </p>
          )}
        </form>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            Apify server token:{' '}
            <span className={apifyConfigured ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {apifyConfigured ? 'Connected via server secret' : 'Not yet set in Settings > Secrets (APIFY_API_TOKEN)'}
            </span>
          </div>
          <div className="font-mono text-slate-500">
            Fixed query params: originLocationCode=DUB · adults=1 · currencyCode=EUR
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Scan Run History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Audit log of automated daily and manual Apify Amadeus executions
            </p>
          </div>
          <button
            type="button"
            disabled={isScanning}
            onClick={onRunScan}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Trigger Scan</span>
          </button>
        </div>

        {scanRuns.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No scans have executed yet. Trigger a manual scan or wait for the scheduled daily run.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">Executed</th>
                  <th className="py-3 px-3">Trigger</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Routes</th>
                  <th className="py-3 px-3 text-right">Offers</th>
                  <th className="py-3 px-3 text-right">Alerts</th>
                  <th className="py-3 px-3 text-right">Lowest Fare</th>
                  <th className="py-3 pl-3 pr-6 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {scanRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-6 pr-3 whitespace-nowrap font-mono text-xs tabular-nums text-slate-800">
                      {formatDateTime(run.startedAt)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-600">
                      {run.trigger === 'scheduled'
                        ? 'Daily Cron'
                        : run.trigger === 'single-route'
                        ? 'Single Route'
                        : 'Manual Run'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          run.status === 'completed'
                            ? 'text-emerald-700'
                            : run.status === 'partial'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {run.status === 'completed'
                          ? 'Completed'
                          : run.status === 'partial'
                          ? 'Partial'
                          : 'Failed'}
                      </span>
                      {run.errorMessage && (
                        <div className="text-xs text-red-700 mt-0.5 max-w-xs truncate" title={run.errorMessage}>
                          {run.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {run.routesScanned}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {run.totalOffersFound}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold text-emerald-700">
                      {run.alertsTriggered}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-900">
                      {run.lowestFareEur !== null ? `€${run.lowestFareEur.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono text-xs tabular-nums text-slate-500">
                      {(run.durationMs / 1000).toFixed(1)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
