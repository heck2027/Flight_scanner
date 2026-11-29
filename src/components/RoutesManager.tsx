import { useState, type FormEvent } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { TripType, WatchedRoute } from '../types/flight';
import { DUBLIN_POPULAR_DESTINATIONS } from '../data/airports';

interface RoutesManagerProps {
  routes: WatchedRoute[];
  isScanning: boolean;
  onAddRoute: (payload: Omit<WatchedRoute, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateRoute: (id: string, patch: Partial<WatchedRoute>) => Promise<void>;
  onDeleteRoute: (id: string) => Promise<void>;
  onScanSingleRoute: (routeId: string) => Promise<void>;
}

export function RoutesManager({
  routes,
  isScanning,
  onAddRoute,
  onUpdateRoute,
  onDeleteRoute,
  onScanSingleRoute,
}: RoutesManagerProps) {
  const [destinationCode, setDestinationCode] = useState('MAD');
  const [destinationCity, setDestinationCity] = useState('Madrid');
  const [country, setCountry] = useState('Spain');
  const [maxPriceEur, setMaxPriceEur] = useState('90');
  const [tripType, setTripType] = useState<TripType>('round-trip');
  const [dateMode, setDateMode] = useState<'rolling' | 'fixed'>('rolling');
  const [daysAhead, setDaysAhead] = useState('21');
  const [tripLengthDays, setTripLengthDays] = useState('4');
  const [fixedDepartureDate, setFixedDepartureDate] = useState('');
  const [fixedReturnDate, setFixedReturnDate] = useState('');
  const [nonStopOnly, setNonStopOnly] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function handlePresetChange(code: string) {
    const preset = DUBLIN_POPULAR_DESTINATIONS.find((d) => d.code === code);
    if (!preset) return;
    setDestinationCode(preset.code);
    setDestinationCity(preset.city);
    setCountry(preset.country);
    setMaxPriceEur(String(preset.suggestedMaxEur));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const code = destinationCode.trim().toUpperCase();
    const maxPrice = Number(maxPriceEur);

    if (!/^[A-Z]{3}$/.test(code) || code === 'DUB') {
      setFormError('Enter a valid 3-letter destination IATA code (other than DUB).');
      return;
    }
    if (!Number.isFinite(maxPrice) || maxPrice < 10) {
      setFormError('Enter a target max price of at least €10.');
      return;
    }
    if (dateMode === 'fixed' && !fixedDepartureDate) {
      setFormError('Select a fixed departure date or switch to rolling daily dates.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddRoute({
        destinationCode: code,
        destinationCity: destinationCity.trim() || code,
        country: country.trim(),
        maxPriceEur: Math.round(maxPrice),
        tripType,
        daysAhead: Math.max(1, Number(daysAhead) || 21),
        tripLengthDays: Math.max(1, Number(tripLengthDays) || 4),
        fixedDepartureDate: dateMode === 'fixed' ? fixedDepartureDate : undefined,
        fixedReturnDate:
          dateMode === 'fixed' && tripType === 'round-trip' && fixedReturnDate ? fixedReturnDate : undefined,
        nonStopOnly,
        active: true,
      });
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add watched route.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add Watched Dublin Route</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Origin locked to Dublin Airport (DUB) · Passengers locked to 1 Adult
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="preset-dest" className="text-xs text-slate-500">
              Quick pick:
            </label>
            <select
              id="preset-dest"
              value={
                DUBLIN_POPULAR_DESTINATIONS.some((d) => d.code === destinationCode) ? destinationCode : ''
              }
              onChange={(e) => handlePresetChange(e.target.value)}
              className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="">Custom IATA...</option>
              {DUBLIN_POPULAR_DESTINATIONS.map((dest) => (
                <option key={dest.code} value={dest.code}>
                  {dest.code} — {dest.city}, {dest.country}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="route-iata" className="block text-xs font-medium text-slate-700 mb-1.5">
                Destination IATA
              </label>
              <input
                id="route-iata"
                type="text"
                maxLength={3}
                value={destinationCode}
                onChange={(e) => setDestinationCode(e.target.value.toUpperCase())}
                placeholder="LIS"
                className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="route-city" className="block text-xs font-medium text-slate-700 mb-1.5">
                City Name
              </label>
              <input
                id="route-city"
                type="text"
                value={destinationCity}
                onChange={(e) => setDestinationCity(e.target.value)}
                placeholder="Lisbon"
                className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="route-max-eur" className="block text-xs font-medium text-slate-700 mb-1.5">
                Alert Threshold (EUR, 1 Adult)
              </label>
              <input
                id="route-max-eur"
                type="number"
                min={10}
                max={5000}
                value={maxPriceEur}
                onChange={(e) => setMaxPriceEur(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="route-trip-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                Trip Type
              </label>
              <select
                id="route-trip-type"
                value={tripType}
                onChange={(e) => setTripType(e.target.value as TripType)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                <option value="round-trip">Round-trip</option>
                <option value="one-way">One-way</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label htmlFor="route-date-mode" className="block text-xs font-medium text-slate-700 mb-1.5">
                Daily Scan Date Window
              </label>
              <select
                id="route-date-mode"
                value={dateMode}
                onChange={(e) => setDateMode(e.target.value as 'rolling' | 'fixed')}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                <option value="rolling">Rolling (N days from scan date)</option>
                <option value="fixed">Fixed travel dates</option>
              </select>
            </div>

            {dateMode === 'rolling' ? (
              <>
                <div>
                  <label htmlFor="route-days-ahead" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Depart In (Days)
                  </label>
                  <input
                    id="route-days-ahead"
                    type="number"
                    min={1}
                    max={330}
                    value={daysAhead}
                    onChange={(e) => setDaysAhead(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                {tripType === 'round-trip' ? (
                  <div>
                    <label htmlFor="route-nights" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Return After (Nights)
                    </label>
                    <input
                      id="route-nights"
                      type="number"
                      min={1}
                      max={60}
                      value={tripLengthDays}
                      onChange={(e) => setTripLengthDays(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>
                ) : (
                  <div className="hidden lg:block" />
                )}
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="route-fixed-dep" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Departure Date
                  </label>
                  <input
                    id="route-fixed-dep"
                    type="date"
                    value={fixedDepartureDate}
                    onChange={(e) => setFixedDepartureDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                {tripType === 'round-trip' ? (
                  <div>
                    <label htmlFor="route-fixed-ret" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Return Date
                    </label>
                    <input
                      id="route-fixed-ret"
                      type="date"
                      value={fixedReturnDate}
                      onChange={(e) => setFixedReturnDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>
                ) : (
                  <div className="hidden lg:block" />
                )}
              </>
            )}

            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={nonStopOnly}
                  onChange={(e) => setNonStopOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>Direct only</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D655E] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Route</span>
              </button>
            </div>
          </div>

          {formError && (
            <p className="text-xs text-red-700" role="alert">
              {formError}
            </p>
          )}
        </form>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Configured Watchlist ({routes.length})</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active routes are scanned every day automatically for 1 adult departing DUB
            </p>
          </div>
        </div>

        {routes.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No routes configured yet. Add a destination above to begin daily monitoring from Dublin Airport.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">Route</th>
                  <th className="py-3 px-3">Date Window</th>
                  <th className="py-3 px-3">Routing</th>
                  <th className="py-3 px-3 text-right">Alert Max (EUR)</th>
                  <th className="py-3 px-3">Daily Scan</th>
                  <th className="py-3 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {routes.map((route) => (
                  <tr key={route.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pl-6 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          DUB → {route.destinationCode}
                        </span>
                        <span className="text-slate-700">{route.destinationCity}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {route.country ? `${route.country} · ` : ''}
                        {route.tripType === 'round-trip' ? 'Round-trip' : 'One-way'} · 1 Adult
                      </div>
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap font-mono text-xs tabular-nums text-slate-700">
                      {route.fixedDepartureDate ? (
                        <span>
                          {route.fixedDepartureDate}
                          {route.fixedReturnDate ? ` → ${route.fixedReturnDate}` : ''}
                        </span>
                      ) : (
                        <span>
                          +{route.daysAhead}d out
                          {route.tripType === 'round-trip' ? ` · ${route.tripLengthDays} nights` : ''}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-600">
                      {route.nonStopOnly ? 'Direct flights only' : 'Direct or connecting'}
                    </td>

                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={10}
                        max={5000}
                        aria-label={`Max EUR price for DUB to ${route.destinationCode}`}
                        defaultValue={route.maxPriceEur}
                        onBlur={(e) => {
                          const parsed = Math.round(Number(e.target.value));
                          if (Number.isFinite(parsed) && parsed >= 10 && parsed !== route.maxPriceEur) {
                            void onUpdateRoute(route.id, { maxPriceEur: parsed });
                          }
                        }}
                        className="w-24 h-8 px-2 text-right font-mono text-sm tabular-nums rounded border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void onUpdateRoute(route.id, { active: !route.active })}
                        className={`text-xs font-medium transition-colors ${
                          route.active ? 'text-emerald-700 hover:text-emerald-900' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        {route.active ? 'Active' : 'Paused'}
                      </button>
                    </td>

                    <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => void onScanSingleRoute(route.id)}
                          className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Play className="w-3 h-3" />
                          <span>Scan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteRoute(route.id)}
                          aria-label={`Delete route DUB to ${route.destinationCode}`}
                          className="h-8 w-8 inline-flex items-center justify-center rounded border border-transparent text-slate-400 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
