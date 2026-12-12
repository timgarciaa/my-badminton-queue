import { useState } from "react";
import { CloudBanner, CloudStatus } from "./components/Cloud";
import { CLOUD, useCloud, useCloudSync, useSyncStatus } from "./lib/cloud";
import { LoginPage } from "./pages/LoginPage";
import { costSummary, money } from "./lib/cost";
import { useRemoteCheckin, useRemoteStatus } from "./lib/remoteCheckin";
import { useScheduleClock } from "./lib/useScheduleClock";
import { SessionTimer } from "./components/SessionTimer";
import { CheckInPage } from "./pages/CheckInPage";
import { CostsPage } from "./pages/CostsPage";
import { GamesPage } from "./pages/GamesPage";
import { PlayersPage } from "./pages/PlayersPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SessionPage } from "./pages/SessionPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StatsPage } from "./pages/StatsPage";
import { useStore } from "./store/useStore";

// Simple stroke icons (24x24 viewBox path data)
const TABS = [
  { id: "session", label: "Courts", icon: "M3 5h18v14H3zM12 5v14M3 12h18" },
  {
    id: "games",
    label: "Games",
    icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3",
  },
  { id: "stats", label: "Stats", icon: "M4 20V11M10 20V5M16 20v-6M2 20h20" },
  { id: "checkin", label: "Check-in", icon: "M5 12l4 4L19 6" },
  {
    id: "players",
    label: "Players",
    icon: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a6 6 0 0112 0v1M16 3.5a4 4 0 010 7M22 21v-1a6 6 0 00-4-5.6",
  },
  {
    id: "costs",
    label: "Costs",
    icon: "M8 21V3h5a4.5 4.5 0 010 9H8M5 6h14M5 9h14",
  },
  {
    id: "schedule",
    label: "Schedule",
    icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2",
  },
  {
    id: "settings",
    label: "Settings",
    icon: "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4",
  },
] as const;

type Tab = (typeof TABS)[number]["id"];

const MOBILE_TABS: Tab[] = ["session", "checkin", "games", "costs"];
const MORE_TABS: Tab[] = ["stats", "players", "schedule", "settings"];
const TAB_MAP = Object.fromEntries(TABS.map((t) => [t.id, t])) as Record<
  Tab,
  (typeof TABS)[number]
>;

/**
 * Organizers sign in before using the app, and a signed-out iPad goes back to
 * signing in. A signed-in iPad keeps working offline (a court with no signal)
 * and saves when it's back online.
 */
export default function App() {
  const signedIn = useCloud((s) => !!s.auth && !!s.club);
  if (!CLOUD || signedIn) return <Main />;
  return <LoginPage />;
}

function Main() {
  const [tab, setTab] = useState<Tab>("session");
  const [moreOpen, setMoreOpen] = useState(false);
  const session = useStore((s) => s.session);
  const c = costSummary(session);
  const newcomers = useRemoteStatus((s) => s.newcomers.length);
  const joinRequests = useSyncStatus((s) => s.waiting);
  const inMore = MORE_TABS.includes(tab);
  useRemoteCheckin();
  useCloudSync();
  useScheduleClock();

  const stats: { label: string; value: string | number }[] = [
    { label: "Present", value: session.attendees.length },
    { label: "Waiting", value: session.queue.length },
    { label: "Playing", value: session.courts.filter(Boolean).length * 4 },
    { label: "Shuttles", value: c.shuttlesUsed },
    c.pricing.style === "perGame"
      ? { label: "Per game", value: money(c.pricing.perGame) }
      : { label: "Per head", value: money(c.perHead) },
  ];

  const selectTab = (next: Tab) => {
    setTab(next);
    setMoreOpen(false);
  };

  return (
    <div className="flex h-full flex-col">
      {/*
        The white header reaches up under the status bar. In the installed app,
        iPadOS blurs a band below the status bar too (its glass edge), so the
        header's content starts below that on tablet-sized screens.
      */}
      <header className="border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top)+0.5rem)] md:pt-[calc(env(safe-area-inset-top)+0.75rem)] md:standalone:pt-[calc(env(safe-area-inset-top)+33px)]">
        <div className="flex items-center gap-3 px-3.5 pb-2.5 sm:px-5 lg:gap-6 lg:px-6 lg:pb-3">
          <h1 className="min-w-0 leading-tight text-teal-700">
            <span className="block truncate text-xl font-black tracking-tight sm:text-2xl">
              <span className="sm:hidden">MBQ</span>
              <span className="hidden sm:inline">My Badminton Queue</span>
            </span>
            <CloudStatus onOpen={() => selectTab("settings")} />
          </h1>
          <div className="ml-auto shrink-0">
            <SessionTimer
              onSchedule={() => selectTab("schedule")}
              onCosts={() => selectTab("costs")}
            />
          </div>
          <div className="hidden gap-6 text-sm text-slate-600 lg:flex">
            {stats.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-5 border-t border-slate-100 px-1 py-1.5 text-slate-600 lg:hidden">
          {stats.map((s) => (
            <Stat key={s.label} label={s.label} value={s.value} compact />
          ))}
        </div>
      </header>

      <CloudBanner />

      <main className="min-h-0 flex-1 overflow-y-auto">
        {tab === "session" && (
          <SessionPage onGoToCheckIn={() => selectTab("checkin")} />
        )}
        {tab === "games" && <GamesPage />}
        {tab === "stats" && <StatsPage />}
        {tab === "checkin" && (
          <CheckInPage onGoToPlayers={() => selectTab("players")} />
        )}
        {tab === "players" && <PlayersPage />}
        {tab === "costs" && <CostsPage />}
        {tab === "schedule" && <SchedulePage />}
        {tab === "settings" && <SettingsPage />}
      </main>

      {/* Clear of the home indicator, without the full safe-area gap below the labels. */}
      <nav
        aria-label="Primary navigation"
        className="border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] standalone:pb-[max(4px,calc(env(safe-area-inset-bottom)-10px))]"
      >
        {/* Tablet / desktop: all 8 tabs in one row */}
        <div className="hidden md:flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => selectTab(t.id)}
              className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-sm font-semibold transition standalone:pb-1 ${
                tab === t.id ? "text-teal-700" : "text-slate-400"
              }`}
            >
              <TabIcon path={t.icon} />
              {t.label}
              {t.id === "checkin" && newcomers > 0 && (
                <span
                  className="d-badge d-badge-sm d-badge-info absolute top-1 left-1/2 ml-2 font-bold"
                  aria-label={`${newcomers} new names`}
                >
                  {newcomers}
                </span>
              )}
              {t.id === "settings" && joinRequests > 0 && (
                <span
                  className="d-badge d-badge-sm d-badge-info absolute top-1 left-1/2 ml-2 font-bold"
                  aria-label={`${joinRequests} asking to join the club`}
                >
                  {joinRequests}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Phone: 4 primary tabs + More sheet */}
        <div className="flex md:hidden">
          {MOBILE_TABS.map((id) => {
            const t = TAB_MAP[id];
            const active = tab === id && !moreOpen;
            return (
              <button
                key={id}
                onClick={() => selectTab(id)}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold transition standalone:pb-1 ${
                  active ? "text-teal-700" : "text-slate-400"
                }`}
              >
                <TabIcon path={t.icon} />
                {t.label}
                {id === "checkin" && newcomers > 0 && (
                  <span
                    className="d-badge d-badge-xs d-badge-info absolute top-1 left-1/2 ml-2 font-bold"
                    aria-label={`${newcomers} new names`}
                  >
                    {newcomers}
                  </span>
                )}
              </button>
            );
          })}
          <button
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold transition standalone:pb-1 ${
              inMore || moreOpen ? "text-teal-700" : "text-slate-400"
            }`}
          >
            <TabIcon path="M4 6h6v6H4zM14 6h6v6h-6zM4 16h6v4H4zM14 16h6v4h-6z" />
            {inMore ? TAB_MAP[tab].label : "More"}
            {joinRequests > 0 && (
              <span
                className="d-badge d-badge-xs d-badge-info absolute top-1 left-1/2 ml-2 font-bold"
                aria-label={`${joinRequests} asking to join the club`}
              >
                {joinRequests}
              </span>
            )}
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-900/40 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More pages"
            className="w-full rounded-t-3xl bg-white p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-xl motion-safe:animate-toast-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-base font-bold text-slate-800">More</h2>
              <button
                className="d-btn d-btn-ghost d-btn-sm"
                onClick={() => setMoreOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {MORE_TABS.map((id) => {
                const t = TAB_MAP[id];
                const active = tab === id;
                return (
                  <button
                    key={id}
                    onClick={() => selectTab(id)}
                    className={`relative flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left font-semibold transition active:scale-[0.98] ${
                      active
                        ? "border-teal-500 bg-teal-50 text-teal-800"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    <TabIcon path={t.icon} />
                    <span className="text-base">{t.label}</span>
                    {id === "settings" && joinRequests > 0 && (
                      <span
                        className="d-badge d-badge-sm d-badge-info ml-auto font-bold"
                        aria-label={`${joinRequests} asking to join the club`}
                      >
                        {joinRequests}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabIcon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}

function Stat({
  label,
  value,
  compact = false,
}: {
  label: string;
  value: string | number;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "text-center" : "text-right"}>
      <div
        className={`leading-tight font-bold text-slate-900 tabular-nums ${
          compact ? "text-sm" : "text-lg"
        }`}
      >
        {value}
      </div>
      <div className={compact ? "text-[10px] leading-tight" : "text-xs"}>
        {label}
      </div>
    </div>
  );
}
