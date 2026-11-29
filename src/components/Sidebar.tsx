import { Bell, CalendarClock, PlaneTakeoff, Route, X } from 'lucide-react';
import type { DailyScheduleConfig } from '../types/flight';

export type NavSection = 'deals' | 'routes' | 'schedule' | 'alerts';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  unreadAlertsCount: number;
  activeRoutesCount: number;
  schedule: DailyScheduleConfig;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  unreadAlertsCount,
  activeRoutesCount,
  schedule,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof PlaneTakeoff;
    count?: number;
  }> = [
    { id: 'deals', label: 'Live Deals', icon: PlaneTakeoff },
    { id: 'routes', label: 'Watched Routes', icon: Route, count: activeRoutesCount },
    { id: 'schedule', label: 'Daily Schedule', icon: CalendarClock },
    { id: 'alerts', label: 'Alert Feed', icon: Bell, count: unreadAlertsCount > 0 ? unreadAlertsCount : undefined },
  ];

  const scheduleTime = `${String(schedule.hour).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')}`;

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between h-16 px-6 border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-[family-name:var(--font-display)]">
          DUB Farewatch
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-4 py-5 space-y-1" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                isActive
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    item.id === 'alerts' && unreadAlertsCount > 0
                      ? 'text-[#0F766E] font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-5 border-t border-slate-200 space-y-3 text-xs">
        <div className="flex items-center justify-between text-slate-500">
          <span>Departure</span>
          <span className="font-mono font-medium text-slate-900">DUB · Dublin</span>
        </div>
        <div className="flex items-center justify-between text-slate-500">
          <span>Passengers</span>
          <span className="font-mono font-medium text-slate-900">1 Adult</span>
        </div>
        <div className="flex items-center justify-between text-slate-500">
          <span>Daily Scan</span>
          <span className="font-mono font-medium text-slate-900 tabular-nums">
            {schedule.enabled ? `${scheduleTime} IST` : 'Paused'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{content}</div>
        </div>
      )}
    </>
  );
}
