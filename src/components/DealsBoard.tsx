import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { formatShortDate, formatTimeOnly, resolveCarrierName } from '../data/airports';

type FilterMode = 'all' | 'alerts' | 'direct';
type SortMode = 'price' | 'date' | 'savings';

interface DealsBoardProps {
  offers: FlightOffer[];
  isScanning: boolean;
  activeScanRoute: string | null;
  apifyConfigured: boolean;
  onRunScan: () => void;
}

export function DealsBoard({
  offers,
  isScanning,
  activeScanRoute,
  apifyConfigured,
  onRunScan,
}: DealsBoardProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('price');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredOffers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offers
      .filter((offer) => {
        if (filterMode === 'alerts' && !offer.belowThreshold) return false;
        if (filterMode === 'direct' && offer.outboundStops > 0) return false;
        if (q) {
          const haystack = `${offer.destinationCode} ${offer.destinationCity} ${offer.primaryCarrier} ${resolveCarrierName(
            offer.primaryCarrier
          )}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === 'date') {
          return a.departureDate.localeCompare(b.departureDate) || a.priceTotal - b.priceTotal;
        }
        if (sortMode === 'savings') {
          return b.savingsEur - a.savingsEur || a.priceTotal - b.priceTotal;
        }
        return a.priceTotal - b.priceTotal;
      });
  }, [offers, filterMode, sortMode, searchQuery]);

  function handleExportCsv() {
    if (filteredOffers.length === 0) return;
    const headers = [
      'Origin',
      'Destination',
      'City',
      'Trip Type',
      'Adults',
      'Departure Date',
      'Return Date',
      'Price',
      'Currency',
      'Target Max EUR',
      'Below Threshold',
      'Carrier',
      'Stops',
      'Outbound Duration',
      'AI Recommendation',
    ];

    const safeCsvCell = (val: string) => {
      const neutralized = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };

    const rows = filteredOffers.map((o) => [
      o.originCode,
      o.destinationCode,
      safeCsvCell(o.destinationCity),
      o.tripType,
      String(o.adults),
      o.departureDate,
      o.returnDate ?? '',
      o.priceTotal.toFixed(2),
      o.currency,
      String(o.targetMaxEur),
      o.belowThreshold ? 'YES' : 'NO',
      safeCsvCell(o.primaryCarrier),
      String(o.outboundStops),
      safeCsvCell(o.outboundDuration),
      safeCsvCell(o.aiRecommendation ?? ''),
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dub-farewatch-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Dublin Departures Fare Ledger</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live 1-adult fares departing DUB · Click any row to inspect flight segments and AI valuation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter city, IATA, airline..."
              aria-label="Filter scanned flights"
              className="h-9 pl-9 pr-3 w-52 rounded-md border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
            />
          </div>

          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 border border-slate-200">
            {(
              [
                { id: 'all', label: 'All Fares' },
                { id: 'alerts', label: 'Below Target' },
                { id: 'direct', label: 'Direct Only' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort flights"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
          >
            <option value="price">Sort: Lowest Fare</option>
            <option value="savings">Sort: Largest Savings</option>
            <option value="date">Sort: Departure Date</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOffers.length === 0}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {isScanning && offers.length === 0 ? (
        <div className="p-6 space-y-3" aria-live="polite">
          <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Scanning Amadeus Self-Service via Apify ({activeScanRoute ?? 'Initializing'})...</span>
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-11 rounded bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : offers.length === 0 ? (
        <div className="px-6 py-14 text-center max-w-md mx-auto space-y-4">
          <h3 className="text-base font-semibold text-slate-900">No Dublin fares scanned yet</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            {apifyConfigured
              ? 'Your Apify Amadeus Self-Service token is connected. Run your first scan now to fetch live 1-adult departures from Dublin Airport and generate an AI deal briefing.'
              : 'Add your APIFY_API_TOKEN in Settings > Secrets, then trigger a scan to fetch live 1-adult fares leaving Dublin Airport (DUB) via the Amadeus Self-Service actor.'}
          </p>
          <div>
            <button
              type="button"
              onClick={onRunScan}
              disabled={isScanning}
              className="px-4 py-2.5 rounded-md bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D655E] transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              Run First DUB Scan
            </button>
          </div>
        </div>
      ) : filteredOffers.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No fares match your current filters</p>
          <p className="text-xs text-slate-500">
            Clear the search query or switch back to All Fares to view all {offers.length} scanned departures.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3 w-8" />
                <th className="py-3 px-3">Route</th>
                <th className="py-3 px-3">Dates</th>
                <th className="py-3 px-3">Carrier & Routing</th>
                <th className="py-3 px-3">Agent Verdict</th>
                <th className="py-3 px-3 text-right">Target Max</th>
                <th className="py-3 pl-3 pr-5 text-right">1-Adult Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredOffers.map((offer) => {
                const isExpanded = expandedId === offer.id;
                return (
                  <Fragment key={offer.id}>
                    <tr
                      onClick={() => setExpandedId(isExpanded ? null : offer.id)}
                      className={`cursor-pointer transition-colors duration-150 ${
                        offer.belowThreshold
                          ? 'bg-emerald-50/35 hover:bg-emerald-50/65'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-2 text-slate-400">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-600" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">
                            DUB → {offer.destinationCode}
                          </span>
                          <span className="text-slate-600">{offer.destinationCity}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {offer.tripType === 'round-trip' ? 'Round-trip' : 'One-way'} · 1 Adult
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono text-xs tabular-nums text-slate-700">
                        <div>{formatShortDate(offer.departureDate)}</div>
                        <div className="text-slate-500 mt-0.5">
                          {offer.returnDate ? `Ret ${formatShortDate(offer.returnDate)}` : 'One-way'}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-sm text-slate-800">{resolveCarrierName(offer.primaryCarrier)}</div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {offer.outboundStops === 0 ? 'Direct' : `${offer.outboundStops} stop`} · {offer.outboundDuration}
                          {offer.bookableSeats !== undefined ? ` · ${offer.bookableSeats} seats` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div
                          className={`text-xs font-semibold ${
                            offer.belowThreshold
                              ? 'text-emerald-700'
                              : offer.aiRecommendation === 'Watch'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {offer.aiRecommendation
                            ? offer.aiRecommendation
                            : offer.belowThreshold
                            ? 'Deal Alert'
                            : 'Above Target'}
                          {offer.belowThreshold && (
                            <span className="font-mono font-normal ml-1.5 tabular-nums">
                              (Save €{offer.savingsEur.toFixed(0)})
                            </span>
                          )}
                        </div>
                        {offer.aiValueNote && (
                          <div className="text-xs text-slate-500 mt-0.5 max-w-xs truncate">
                            {offer.aiValueNote}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap font-mono text-xs tabular-nums text-slate-500">
                        €{offer.targetMaxEur.toFixed(0)}
                      </td>

                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div
                          className={`font-mono text-base font-semibold tabular-nums ${
                            offer.belowThreshold ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {offer.currency === 'EUR' ? '€' : `${offer.currency} `}
                          {offer.priceTotal.toFixed(2)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {offer.belowThreshold ? 'Below threshold' : 'Over target'}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={7} className="px-6 py-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {offer.itineraries.length > 0 ? (
                              offer.itineraries.map((itin, idx) => (
                                <div key={`${offer.id}-itin-${idx}`} className="space-y-2">
                                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 border-b border-slate-200 pb-1.5">
                                    <span>
                                      {itin.direction === 'outbound' ? 'Outbound Itinerary' : 'Return Itinerary'}
                                    </span>
                                    <span className="font-mono font-normal text-slate-500 tabular-nums">
                                      {itin.stops === 0 ? 'Direct' : `${itin.stops} stop`} · Total {itin.duration}
                                    </span>
                                  </div>
                                  <div className="space-y-2">
                                    {itin.segments.map((seg, segIdx) => (
                                      <div
                                        key={`${offer.id}-seg-${idx}-${segIdx}`}
                                        className="flex items-center justify-between text-xs text-slate-700"
                                      >
                                        <div className="font-mono tabular-nums">
                                          <span className="font-semibold text-slate-900">{seg.departureIata}</span>{' '}
                                          <span>{formatTimeOnly(seg.departureAt)}</span>
                                          <span className="mx-2 text-slate-400">→</span>
                                          <span className="font-semibold text-slate-900">{seg.arrivalIata}</span>{' '}
                                          <span>{formatTimeOnly(seg.arrivalAt)}</span>
                                        </div>
                                        <div className="text-slate-500 font-mono tabular-nums">
                                          {seg.flightNumber} · {seg.duration}
                                          {seg.aircraftCode ? ` · ${seg.aircraftCode}` : ''}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="text-xs text-slate-500">
                                Segment details not returned by upstream offer payload.
                              </div>
                            )}
                          </div>
                          {offer.aiValueNote && (
                            <div className="mt-4 pt-3 border-t border-slate-200 text-xs text-slate-600">
                              <span className="font-semibold text-slate-800 mr-1.5">AI Agent Note:</span>
                              {offer.aiValueNote}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
