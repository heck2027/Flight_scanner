import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Menu, RefreshCw } from 'lucide-react';
import type {
  AgentCommandResponse,
  AppStatePayload,
  DailyScheduleConfig,
  FlightAlert,
  WatchedRoute,
} from './types/flight';
import { Sidebar, type NavSection } from './components/Sidebar';
import { BriefingBanner } from './components/BriefingBanner';
import { AgentCommandBar } from './components/AgentCommandBar';
import { DealsBoard } from './components/DealsBoard';
import { RoutesManager } from './components/RoutesManager';
import { SchedulePanel } from './components/SchedulePanel';
import { AlertsFeed } from './components/AlertsFeed';

const SECTION_TITLES: Record<NavSection, string> = {
  deals: 'Live Deals',
  routes: 'Watched Routes',
  schedule: 'Daily Schedule',
  alerts: 'Alert Feed',
};

function getInitialNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export default function App() {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSection>('deals');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [localScanning, setLocalScanning] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getInitialNotificationPermission);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) {
        throw new Error(`Failed to load scanner state (${res.status})`);
      }
      const data = (await res.json()) as AppStatePayload;
      setState(data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to connect to DUB Farewatch server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  const isScanning = Boolean(localScanning || state?.scheduler.isScanning);

  // Poll server progress while a scan is executing so live route progress updates smoothly
  useEffect(() => {
    if (!isScanning) return;
    const timer = window.setInterval(() => {
      void fetchState();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isScanning, fetchState]);

  function fireBrowserNotifications(newAlerts: FlightAlert[]) {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      Notification.permission !== 'granted' ||
      newAlerts.length === 0
    ) {
      return;
    }

    const top = newAlerts[0];
    const title =
      newAlerts.length === 1
        ? `Cheap DUB Flight: ${top.destinationCity} €${top.priceTotal.toFixed(0)}`
        : `${newAlerts.length} Cheap Flights Found from Dublin`;
    const body =
      newAlerts.length === 1
        ? `DUB → ${top.destinationCode} on ${top.departureDate} (1 adult, €${top.savingsEur.toFixed(
            0
          )} below target).`
        : `Lowest alert: DUB → ${top.destinationCode} (${top.destinationCity}) at €${top.priceTotal.toFixed(
            0
          )} for 1 adult.`;

    try {
      new Notification(title, { body });
    } catch {
      // Ignore notification construction errors in restricted iframe environments
    }
  }

  async function handleRunScan(routeId?: string) {
    if (isScanning) return;
    setLocalScanning(true);
    setScanError(null);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/scan/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(routeId ? { routeId } : {}),
      });
      const payload = (await res.json()) as {
        error?: string;
        code?: string;
        state?: AppStatePayload;
        newAlerts?: FlightAlert[];
        scanRun?: { totalOffersFound: number; alertsTriggered: number };
      };

      if (payload.state) {
        setState(payload.state);
      }

      if (!res.ok) {
        setScanError(payload.error || 'Flight scan did not complete.');
        return;
      }

      const newAlerts = payload.newAlerts ?? [];
      if (newAlerts.length > 0) {
        fireBrowserNotifications(newAlerts);
      }

      const foundCount = payload.scanRun?.totalOffersFound ?? 0;
      const alertCount = payload.scanRun?.alertsTriggered ?? 0;
      setStatusMessage(
        alertCount > 0
          ? `Scan complete: ${foundCount} 1-adult fares found from Dublin, ${alertCount} below target.`
          : `Scan complete: ${foundCount} 1-adult fares checked from Dublin.`
      );
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to reach scan endpoint.');
    } finally {
      setLocalScanning(false);
    }
  }

  async function handleAddRoute(routePayload: Omit<WatchedRoute, 'id' | 'createdAt'>) {
    const res = await fetch('/api/routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(routePayload),
    });
    const data = (await res.json()) as { error?: string; state?: AppStatePayload };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to add route');
    }
    if (data.state) setState(data.state);
  }

  async function handleUpdateRoute(id: string, patch: Partial<WatchedRoute>) {
    const res = await fetch(`/api/routes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { error?: string; state?: AppStatePayload };
    if (!res.ok) {
      setScanError(data.error || 'Failed to update route.');
      return;
    }
    if (data.state) setState(data.state);
  }

  async function handleDeleteRoute(id: string) {
    const res = await fetch(`/api/routes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { error?: string; state?: AppStatePayload };
    if (res.ok && data.state) {
      setState(data.state);
    }
  }

  async function handleUpdateSchedule(patch: Partial<DailyScheduleConfig>) {
    const res = await fetch('/api/schedule', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { error?: string; state?: AppStatePayload };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save schedule');
    }
    if (data.state) setState(data.state);
  }

  async function handleMarkAlertRead(id: string) {
    const res = await fetch(`/api/alerts/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    const data = (await res.json()) as { state?: AppStatePayload };
    if (res.ok && data.state) setState(data.state);
  }

  async function handleMarkAllAlertsRead() {
    const res = await fetch('/api/alerts/read-all', { method: 'POST' });
    const data = (await res.json()) as { state?: AppStatePayload };
    if (res.ok && data.state) setState(data.state);
  }

  async function handleDeleteAlert(id: string) {
    const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = (await res.json()) as { state?: AppStatePayload };
    if (res.ok && data.state) setState(data.state);
  }

  async function handleRequestNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
  }

  async function handleAgentCommand(instruction: string): Promise<AgentCommandResponse> {
    const res = await fetch('/api/agent/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction }),
    });
    const data = (await res.json()) as AgentCommandResponse & {
      error?: string;
      state?: AppStatePayload;
    };
    if (!res.ok) {
      throw new Error(data.error || 'AI agent could not process instruction.');
    }
    if (data.state) {
      setState(data.state);
    }
    return {
      reply: data.reply,
      addedRoutes: data.addedRoutes ?? [],
      updatedSchedule: data.updatedSchedule,
    };
  }

  if (loading || !state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-slate-600 text-sm">
        <div className="flex items-center gap-2.5">
          <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
          <span>Loading DUB Farewatch...</span>
        </div>
      </div>
    );
  }

  const unreadAlertsCount = state.alerts.filter((a) => !a.read).length;
  const activeRoutesCount = state.routes.filter((r) => r.active).length;
  const lastScanAt = state.scanRuns[0]?.startedAt;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unreadAlertsCount={unreadAlertsCount}
        activeRoutesCount={activeRoutesCount}
        schedule={state.scheduler.config}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap shrink-0">Dublin (DUB)</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{SECTION_TITLES[activeSection]}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => void handleRunScan()}
              className="h-9 px-4 inline-flex items-center gap-2 rounded-md bg-[#0F766E] text-white text-xs sm:text-sm font-medium hover:bg-[#0D655E] transition-colors duration-150 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>
                {isScanning
                  ? state.scheduler.activeScanRoute
                    ? `Scanning ${state.scheduler.activeScanRoute}`
                    : 'Scanning DUB...'
                  : 'Run Scan Now'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {!state.integrations.apifyConfigured && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50/70 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950"
            >
              <div className="flex items-start sm:items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Apify token required for live scans:</strong> Add{' '}
                  <code className="font-mono font-semibold">APIFY_API_TOKEN</code> in{' '}
                  <strong>Settings &gt; Secrets</strong> to connect your Apify Amadeus Self-Service actor (
                  <code className="font-mono">{state.integrations.actorId}</code>) on the server.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchState()}
                className="text-amber-900 underline underline-offset-2 font-medium whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Re-check Secret
              </button>
            </div>
          )}

          {scanError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-5 py-3.5 flex items-center justify-between gap-4 text-xs text-red-900"
            >
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => setScanError(null)}
                className="font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {statusMessage && !scanError && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-5 py-3.5 flex items-center justify-between gap-4 text-xs text-emerald-900"
            >
              <span>{statusMessage}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeSection === 'deals' && (
            <>
              <BriefingBanner
                briefing={state.latestBriefing}
                offers={state.offers}
                alerts={state.alerts}
                routes={state.routes}
                schedule={state.scheduler.config}
                nextRunAt={state.scheduler.nextRunAt}
                lastScanAt={lastScanAt}
              />

              <AgentCommandBar
                geminiConfigured={state.integrations.geminiConfigured}
                onSendCommand={handleAgentCommand}
              />

              <DealsBoard
                offers={state.offers}
                isScanning={isScanning}
                activeScanRoute={state.scheduler.activeScanRoute}
                apifyConfigured={state.integrations.apifyConfigured}
                onRunScan={() => void handleRunScan()}
              />
            </>
          )}

          {activeSection === 'routes' && (
            <RoutesManager
              routes={state.routes}
              isScanning={isScanning}
              onAddRoute={handleAddRoute}
              onUpdateRoute={handleUpdateRoute}
              onDeleteRoute={handleDeleteRoute}
              onScanSingleRoute={(routeId) => handleRunScan(routeId)}
            />
          )}

          {activeSection === 'schedule' && (
            <SchedulePanel
              config={state.scheduler.config}
              nextRunAt={state.scheduler.nextRunAt}
              scanRuns={state.scanRuns}
              isScanning={isScanning}
              apifyConfigured={state.integrations.apifyConfigured}
              onUpdateSchedule={handleUpdateSchedule}
              onRunScan={() => void handleRunScan()}
            />
          )}

          {activeSection === 'alerts' && (
            <AlertsFeed
              alerts={state.alerts}
              notificationPermission={notificationPermission}
              onRequestNotifications={handleRequestNotifications}
              onMarkRead={handleMarkAlertRead}
              onMarkAllRead={handleMarkAllAlertsRead}
              onDeleteAlert={handleDeleteAlert}
            />
          )}
        </main>
      </div>
    </div>
  );
}
