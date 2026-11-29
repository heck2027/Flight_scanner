import { useState } from 'react';
import { Bell, BellRing, Check, Copy, Trash2 } from 'lucide-react';
import type { FlightAlert } from '../types/flight';
import { formatDateTime, formatShortDate, resolveCarrierName } from '../data/airports';

interface AlertsFeedProps {
  alerts: FlightAlert[];
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteAlert: (id: string) => Promise<void>;
}

export function AlertsFeed({
  alerts,
  notificationPermission,
  onRequestNotifications,
  onMarkRead,
  onMarkAllRead,
  onDeleteAlert,
}: AlertsFeedProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [copied, setCopied] = useState(false);

  const visibleAlerts = filter === 'unread' ? alerts.filter((a) => !a.read) : alerts;
  const unreadCount = alerts.filter((a) => !a.read).length;

  async function handleCopyDigest() {
    if (visibleAlerts.length === 0) return;
    const lines = visibleAlerts.map(
      (a) =>
        `DUB -> ${a.destinationCode} (${a.destinationCity}) | €${a.priceTotal.toFixed(2)} (Target €${
          a.targetMaxEur
        }, Save €${a.savingsEur.toFixed(0)}) | ${a.departureDate}${a.returnDate ? ` to ${a.returnDate}` : ' one-way'} | 1 Adult | ${resolveCarrierName(
          a.primaryCarrier
        )} | ${a.aiNote}`
    );
    await navigator.clipboard.writeText(`DUB Farewatch Cheap Flight Alerts:\n${lines.join('\n')}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Cheap Flight Alerts</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically triggered whenever a 1-adult Dublin departure drops at or below your target EUR price
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notificationPermission !== 'unsupported' && notificationPermission !== 'granted' && (
            <button
              type="button"
              onClick={() => void onRequestNotifications()}
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md border border-[#0F766E] text-[#0F766E] text-xs font-medium hover:bg-[#0F766E]/5 transition-colors whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Enable Browser Alerts</span>
            </button>
          )}

          {notificationPermission === 'granted' && (
            <span className="text-xs text-emerald-700 font-medium px-1">Browser alerts active</span>
          )}

          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                filter === 'unread' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <button
            type="button"
            disabled={visibleAlerts.length === 0}
            onClick={() => void handleCopyDigest()}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Digest'}</span>
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void onMarkAllRead()}
              className="h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Mark All Read
            </button>
          )}
        </div>
      </div>

      {visibleAlerts.length === 0 ? (
        <div className="px-6 py-14 text-center max-w-md mx-auto space-y-2">
          <Bell className="w-6 h-6 text-slate-300 mx-auto" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            {filter === 'unread' ? 'No unread deal alerts' : 'No cheap flight alerts triggered yet'}
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            When the daily scanner finds a 1-adult flight leaving Dublin Airport at or below your EUR target threshold,
            the alert appears here with full routing and savings details.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {visibleAlerts.map((alert) => (
            <article
              key={alert.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors ${
                alert.read ? 'bg-white' : 'bg-emerald-50/35'
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="font-mono font-semibold text-slate-900">
                    DUB → {alert.destinationCode}
                  </span>
                  <span className="font-medium text-slate-800">{alert.destinationCity}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {alert.currency === 'EUR' ? '€' : `${alert.currency} `}
                    {alert.priceTotal.toFixed(2)}
                  </span>
                  <span className="text-xs text-emerald-700 font-mono tabular-nums">
                    (€{alert.savingsEur.toFixed(0)} under €{alert.targetMaxEur} target)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                  <span>
                    {formatShortDate(alert.departureDate)}
                    {alert.returnDate ? ` → ${formatShortDate(alert.returnDate)}` : ' (One-way)'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{resolveCarrierName(alert.primaryCarrier)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{alert.outboundStops === 0 ? 'Direct' : `${alert.outboundStops} stop`}</span>
                  <span aria-hidden="true">·</span>
                  <span>{alert.outboundDuration}</span>
                  <span aria-hidden="true">·</span>
                  <span>1 Adult</span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{alert.aiNote}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {formatDateTime(alert.createdAt)}
                </span>
                {!alert.read && (
                  <button
                    type="button"
                    onClick={() => void onMarkRead(alert.id)}
                    className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Mark Read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onDeleteAlert(alert.id)}
                  aria-label={`Dismiss alert for DUB to ${alert.destinationCode}`}
                  className="h-8 w-8 inline-flex items-center justify-center rounded text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
