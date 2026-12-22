import {
  X,
  type LucideIcon,
  LayoutDashboard,
  ArrowLeftRight,
  CalendarRange,
  BarChart3,
  FileText,
  TrendingUp,
  Home,
  Landmark,
  Bitcoin,
  Repeat,
  Briefcase,
  Upload,
  Settings,
  ListChecks,
  ShieldCheck,
  Archive,
  Gauge,
  Wallet,
  Target,
  ChevronDown,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/button';

interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  note?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
  /** Folded away until opened; pages used a few times a month rather than daily. */
  collapsible?: boolean;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Money',
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard, note: 'Household health' },
      { path: '/budget', label: 'Budget', icon: Target, note: 'Limits, pace, bills coming up' },
      { path: '/monthly', label: 'Monthly Overview', icon: CalendarRange, note: 'The month in brief' },
      { path: '/transactions', label: 'Transactions', icon: ArrowLeftRight, note: 'Raw ledger' },
      { path: '/review', label: 'Review Inbox', icon: ListChecks, note: 'Fix data issues' },
      { path: '/analytics', label: 'Analytics', icon: BarChart3, note: 'Patterns and trends' },
    ],
  },
  {
    label: 'Wealth',
    items: [
      { path: '/portfolio', label: 'Portfolio', icon: Wallet, note: 'Net worth, line by line' },
      { path: '/investments', label: 'Investments', icon: TrendingUp, note: 'Holdings and prices' },
      { path: '/committee', label: 'Committee', icon: Users, note: 'Second opinions on holdings' },
      { path: '/mortgage', label: 'Mortgage', icon: Home, note: 'Property financing' },
      { path: '/pillar3a', label: 'Pillar 3a', icon: Landmark, note: 'Tax-advantaged savings' },
      { path: '/crypto', label: 'Crypto', icon: Bitcoin, note: 'Wallet balances' },
    ],
  },
  {
    label: 'In and out',
    items: [
      { path: '/import', label: 'Import', icon: Upload, note: 'Bring in statements' },
      { path: '/work-expenses', label: 'Work Expenses', icon: Briefcase, note: 'Upload expense reports' },
      { path: '/subscriptions', label: 'Subscriptions', icon: Repeat, note: 'Recurring spend' },
    ],
  },
  {
    label: 'Housekeeping',
    collapsible: true,
    items: [
      { path: '/reconciliation', label: 'Reconciliation', icon: ShieldCheck, note: 'Statement checks' },
      { path: '/data-quality', label: 'Data Quality', icon: Gauge, note: 'System health' },
      { path: '/reports', label: 'Reports', icon: FileText, note: 'Monthly spending reports' },
      { path: '/report-archive', label: 'Report Archive', icon: Archive, note: 'Saved monthly snapshots' },
      { path: '/settings', label: 'Settings', icon: Settings, note: 'Local configuration' },
    ],
  },
];

const OPEN_GROUPS_KEY = 'nav-open-groups';

function readOpenGroups(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) ?? '[]') as unknown;
    return Array.isArray(stored) ? stored.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState<string[]>(readOpenGroups);

  function toggleGroup(label: string) {
    setOpenGroups((prev) => {
      const next = prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label];
      try {
        localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the choice simply does not persist.
      }
      return next;
    });
  }

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-30 bg-stone-950/30 backdrop-blur-sm transition-opacity lg:hidden',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
      />

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[18rem] flex-col border-r border-white/50 bg-[linear-gradient(180deg,rgba(246,241,232,0.94)_0%,rgba(239,235,226,0.92)_52%,rgba(234,231,224,0.96)_100%)] shadow-[0_24px_70px_rgba(61,46,33,0.18)] backdrop-blur-2xl transition-transform duration-300 lg:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="border-b border-stone-200/80 px-5 py-5">
          <div className="flex items-start justify-between lg:block">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-stone-900 text-sm font-semibold text-stone-50 shadow-lg shadow-stone-900/15">
                B
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-stone-500">
                  Local finance cockpit
                </p>
                <p className="font-[var(--font-display)] text-2xl tracking-tight text-stone-900">
                  Budget
                </p>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Close navigation"
              className="lg:hidden"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {NAV_GROUPS.map((group) => {
            // A folded group opens itself while one of its pages is showing.
            const holdsCurrentPage = group.items.some((item) => item.path === pathname);
            const open = !group.collapsible || holdsCurrentPage || openGroups.includes(group.label);
            return (
            <div key={group.label}>
              {group.collapsible ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  aria-expanded={open}
                  className="mb-1.5 flex w-full items-center justify-between rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-stone-500 hover:bg-white/70 hover:text-stone-800"
                >
                  {group.label}
                  <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
                </button>
              ) : (
                <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-stone-500">
                  {group.label}
                </p>
              )}
              {open && (
              <div className="space-y-1">
                {group.items.map(({ path, label, icon: Icon, note }) => (
                  <NavLink
                    key={path}
                    to={path}
                    end={path === '/'}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-3 rounded-[1rem] border px-2.5 py-2 transition-all',
                        isActive
                          ? 'border-stone-900 bg-stone-900 text-stone-50 shadow-lg shadow-stone-900/10'
                          : 'border-transparent bg-transparent text-stone-600 hover:border-white/80 hover:bg-white/80 hover:text-stone-900',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <div
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                            isActive
                              ? 'bg-white/14 text-stone-50'
                              : 'bg-stone-900/6 text-stone-700 group-hover:bg-stone-900/10',
                          )}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{label}</p>
                          {note && (
                            <p
                              className={cn(
                                'truncate text-xs',
                                isActive ? 'text-stone-300' : 'text-stone-500',
                              )}
                            >
                              {note}
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
              )}
            </div>
            );
          })}
        </nav>

      </aside>
    </>
  );
}
