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
  const session = useStore((s) => s.session);
  const c = costSummary(session);
  const newcomers = useRemoteStatus((s) => s.newcomers.length);
  const joinRequests = useSyncStatus((s) => s.waiting);
  useRemoteCheckin();
  useCloudSync();
  useScheduleClock();

  return (
    <div className="flex h-full flex-col">
      {/*
        The white header reaches up under the status bar. In the installed app,
        iPadOS blurs a band below the status bar too (its glass edge), so the
        header's content starts below that.
      */}
      <header className="flex items-center gap-6 border-b border-slate-200 bg-white px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 standalone:pt-[calc(env(safe-area-inset-top)+33px)]">
        <h1 className="leading-tight whitespace-nowrap text-teal-700">
          <span className="block text-2xl font-black tracking-tight">
            My Badminton Queue
          </span>
          <CloudStatus onOpen={() => setTab("settings")} />
        </h1>
        <div className="ml-auto">
          <SessionTimer
            onSchedule={() => setTab("schedule")}
            onCosts={() => setTab("costs")}
          />
        </div>
        <div className="flex gap-6 text-sm text-slate-600">
          <Stat label="Present" value={session.attendees.length} />
          <Stat label="Waiting" value={session.queue.length} />
          <Stat
            label="Playing"
            value={session.courts.filter(Boolean).length * 4}
          />
          <Stat label="Shuttles" value={c.shuttlesUsed} />
          {c.pricing.style === "perGame" ? (
            <Stat label="Per game" value={money(c.pricing.perGame)} />
          ) : (
            <Stat label="Per head" value={money(c.perHead)} />
          )}
        </div>
      </header>

      <CloudBanner />

      <main className="min-h-0 flex-1 overflow-y-auto">
        {tab === "session" && (
          <SessionPage onGoToCheckIn={() => setTab("checkin")} />
        )}
        {tab === "games" && <GamesPage />}
        {tab === "stats" && <StatsPage />}
        {tab === "checkin" && (
          <CheckInPage onGoToPlayers={() => setTab("players")} />
        )}
        {tab === "players" && <PlayersPage />}
        {tab === "costs" && <CostsPage />}
        {tab === "schedule" && <SchedulePage />}
        {tab === "settings" && <SettingsPage />}
      </main>

      {/* Clear of the home indicator, without the full safe-area gap below the labels. */}
      <nav className="flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] standalone:pb-[max(4px,calc(env(safe-area-inset-bottom)-10px))]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-sm font-semibold transition standalone:pb-1 ${
              tab === t.id ? "text-teal-700" : "text-slate-400"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={t.icon} />
            </svg>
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
      </nav>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="text-right">
      <div className="text-lg leading-tight font-bold text-slate-900 tabular-nums">
        {value}
      </div>
      <div className="text-xs">{label}</div>
    </div>
  );
}
