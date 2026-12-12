import { useCallback, useEffect, useState } from "react";
import {
  clashLabel,
  CLOUD,
  type ClubSnapshot,
  decideMember,
  fetchClub,
  fetchLink,
  fetchMembers,
  fetchVisits,
  fromDocs,
  keepThisDevice,
  type Member,
  publicLink,
  saveLink,
  signOut,
  takeClubData,
  useCloud,
  useSyncStatus,
  type Visits,
} from "../lib/cloud";
import { exportBackup } from "../lib/backup";
import { useStore } from "../store/useStore";

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

export function CloudIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 8.5a4 4 0 01-.5 9.5z" />
    </svg>
  );
}

const LABELS = {
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline, will save",
  conflict: "Not saved",
} as const;

/** Next to the title while signed in: the club, and whether changes are saved. */
export function CloudStatus({ onOpen }: { onOpen: () => void }) {
  const club = useCloud((s) => s.club);
  const status = useSyncStatus((s) => s.status);
  if (!CLOUD || !club) return null;
  const ok = status === "saved" || status === "saving";
  return (
    <button
      onClick={onOpen}
      className={`flex max-w-full items-center gap-1 text-xs font-semibold sm:text-sm ${ok ? "text-teal-600/80" : "text-amber-700"}`}
      title="Club account"
    >
      <CloudIcon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
      <span className="max-w-28 truncate sm:max-w-40">{club.name}</span>
      <span className="shrink-0 font-normal opacity-80">· {LABELS[status]}</span>
    </button>
  );
}

/** How many people opened the public stats page: today, this week, this month and ever, with the last 14 days as bars. */
function PageVisits() {
  const [visits, setVisits] = useState<Visits | null>(null);
  useEffect(() => {
    fetchVisits().then(setVisits, () => {});
  }, []);
  if (!visits) return null;
  const day = (n: number) =>
    new Date(Date.now() - n * 86_400_000).toLocaleDateString("en-CA");
  const byDay = new Map(visits.days.map((d) => [d.day, d]));
  const last = Array.from({ length: 14 }, (_, i) => {
    const d = day(13 - i);
    return {
      day: d,
      views: byDay.get(d)?.views ?? 0,
      visitors: byDay.get(d)?.visitors ?? 0,
    };
  });
  const top = Math.max(1, ...last.map((d) => d.visitors));
  const label = (d: string) =>
    new Date(`${d}T00:00`).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  const tiles: [string, number][] = [
    ["Today", byDay.get(day(0))?.visitors ?? 0],
    ["7 days", visits.week],
    ["30 days", visits.month],
    ["All time", visits.visitors],
  ];
  return (
    <div className="mt-3 border-t border-slate-200 pt-2">
      <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
        Visitors
      </div>
      <div className="mt-1 grid grid-cols-4 gap-2">
        {tiles.map(([name, n]) => (
          <div key={name}>
            <div className="text-xl font-black text-slate-800 tabular-nums">
              {n}
            </div>
            <div className="text-xs text-slate-500">{name}</div>
          </div>
        ))}
      </div>
      <div
        className="mt-2 flex h-10 items-end gap-1"
        aria-label="Visitors each day, last 14 days"
      >
        {last.map((d) => (
          <div
            key={d.day}
            className={`flex-1 rounded-sm ${d.visitors ? "bg-teal-500" : "bg-slate-200"}`}
            style={{ height: `${Math.max(8, (d.visitors / top) * 100)}%` }}
            title={`${label(d.day)}: ${plural(d.visitors, "person", "people")}, ${plural(d.views, "view")}`}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        People are counted by phone or computer; your own signed-in devices
        aren&apos;t counted. Last 14 days shown.
      </p>
    </div>
  );
}

/** Shown under the header when the club was changed on another device, so saving needs the organizer. */
export function CloudBanner() {
  const club = useCloud((s) => s.club);
  const status = useSyncStatus((s) => s.status);
  const clashes = useSyncStatus((s) => s.clashes);
  const [busy, setBusy] = useState(false);
  if (!CLOUD || !club || status !== "conflict") return null;

  const resolve = async (keep: "club" | "device") => {
    const lose =
      keep === "device"
        ? `${club.name}'s data in the cloud`
        : "this iPad's changes";
    if (
      !confirm(
        `Replace ${lose}? A copy is kept in Settings → Backup in case you need it back.`,
      )
    )
      return;
    setBusy(true);
    try {
      const snap = await fetchClub();
      if (keep === "club") takeClubData(snap);
      else keepThisDevice(snap);
    } catch {
      alert(
        "Couldn't reach the club. Check the internet connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 lg:flex-nowrap lg:gap-3 lg:px-6 lg:text-base"
    >
      <CloudIcon className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        Another device also changed {clashLabel(clashes ?? [])} in{" "}
        <strong>{club.name}</strong>. Pick which to keep; this iPad keeps
        working meanwhile.
      </span>
      <div className="flex w-full gap-2 sm:w-auto">
        <button
          className="d-btn d-btn-sm d-btn-warning flex-1 sm:flex-initial"
          disabled={busy}
          onClick={() => resolve("device")}
        >
          Keep this iPad&apos;s
        </button>
        <button
          className="d-btn d-btn-sm flex-1 sm:flex-initial"
          disabled={busy}
          onClick={() => resolve("club")}
        >
          Use the other device&apos;s
        </button>
      </div>
    </div>
  );
}

/** Settings card: the club this iPad saves to, its join code, its organizers, and signing out. */
export function ClubAccountCard() {
  const auth = useCloud((s) => s.auth);
  const club = useCloud((s) => s.club);
  const status = useSyncStatus((s) => s.status);
  const savedAt = useSyncStatus((s) => s.savedAt);
  if (!CLOUD || !auth || !club) return null;

  return (
    <div className="d-card d-card-border bg-base-100 shadow-sm">
      <div className="d-card-body gap-3 p-4">
        <h2 className="d-card-title text-lg">
          <CloudIcon className="h-5 w-5 text-teal-700" />
          {club.name}
        </h2>
        <p className="text-sm text-slate-600">
          Signed in as <strong>{auth.username}</strong>. This iPad saves to the
          club a few seconds after each change, and catches up when it&apos;s
          back online.
        </p>
        <p
          className={`text-sm font-semibold ${status === "saved" || status === "saving" ? "text-teal-700" : "text-amber-700"}`}
        >
          {LABELS[status]}
          {status === "saved" && savedAt && ` at ${time(savedAt)}`}
        </p>
        {club.code && (
          <div className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
            <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
              Join code
            </div>
            <div className="font-mono text-2xl font-black tracking-[0.2em] text-slate-800 select-text">
              {club.code}
            </div>
            <p className="text-xs text-slate-500">
              New organizers enter this when they create an account. You approve
              them here.
            </p>
          </div>
        )}
        <PublicStatsLink />
        <Organizers me={auth.username} />
        <button
          className="d-btn d-btn-sm self-start"
          onClick={() =>
            confirm(
              `Sign out of ${club.name}? This iPad keeps its data but stops saving to the club.`,
            ) && signOut()
          }
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/** The club's public stats page: its link to share, and changing its name. */
function PublicStatsLink() {
  const [slug, setSlug] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchLink().then(setSlug, () => setFailed(true));
  }, []);

  if (failed)
    return (
      <p className="text-sm text-slate-500">
        The public stats link shows here when the iPad is online.
      </p>
    );
  if (!slug) return null;
  const link = publicLink(slug);

  const share = async () => {
    if (navigator.share) {
      await navigator
        .share({ title: "Player stats", url: link })
        .catch(() => {});
    } else {
      await navigator.clipboard?.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const save = async () => {
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      setSlug(await saveLink(editing));
      setEditing(null);
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Couldn't reach the club. Check the internet connection."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
      <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
        Public stats page
      </div>
      {editing === null ? (
        <>
          <a
            className="block truncate font-semibold text-teal-700 underline select-text"
            href={link}
            target="_blank"
            rel="noreferrer"
          >
            {link.replace(/^https?:\/\//, "")}
          </a>
          <div className="mt-1.5 flex gap-2">
            <button
              className="d-btn d-btn-sm d-btn-primary d-btn-soft"
              onClick={share}
            >
              {copied ? "Copied" : "Share link"}
            </button>
            <button
              className="d-btn d-btn-sm d-btn-ghost"
              onClick={() => setEditing(slug)}
            >
              Change
            </button>
          </div>
        </>
      ) : (
        <form
          className="mt-1 space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="flex items-center gap-1 text-sm text-slate-500">
            <span className="shrink-0">…{import.meta.env.BASE_URL}</span>
            <input
              className="field h-10 min-w-0 py-1 text-base"
              aria-label="Link name"
              autoCapitalize="none"
              autoCorrect="off"
              maxLength={30}
              value={editing}
              onChange={(e) =>
                setEditing(
                  e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                )
              }
            />
          </label>
          {error && (
            <p className="text-sm font-semibold text-rose-700">{error}</p>
          )}
          <div className="flex gap-2">
            <button
              className="d-btn d-btn-sm d-btn-primary"
              disabled={busy || editing.length < 3}
            >
              Save
            </button>
            <button
              type="button"
              className="d-btn d-btn-sm d-btn-ghost"
              onClick={() => {
                setEditing(null);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-500">
            3 to 30 letters, numbers or dashes. The old link stops working.
          </p>
        </form>
      )}
      <PageVisits />
      <p className="mt-1.5 text-xs text-slate-500">
        Anyone with the link can see players&apos; names, ranks, records and
        games, without signing in. Costs and payments aren&apos;t shown.
      </p>
    </div>
  );
}

/** The club's organizers, and people asking to join: approve or decline. */
function Organizers({ me }: { me: string }) {
  const waiting = useSyncStatus((s) => s.waiting);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchMembers().then(
      (m) => {
        setMembers(m);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  // Reload when the count of people waiting changes (checked every few minutes).
  useEffect(load, [load, waiting]);

  const decide = async (m: Member, approve: boolean) => {
    if (!approve) {
      const ask = m.approved
        ? `Remove ${m.username} as an organizer? Their account is deleted.`
        : `Decline ${m.username}'s request to join?`;
      if (!confirm(ask)) return;
    }
    setBusy(m.username);
    try {
      await decideMember(m.username, approve);
      load();
    } catch {
      alert(
        "Couldn't reach the club. Check the internet connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  if (failed)
    return (
      <p className="text-sm text-slate-500">
        Organizers show here when the iPad is online.
      </p>
    );
  if (!members) return null;
  const requests = members.filter((m) => !m.approved);
  const organizers = members.filter((m) => m.approved);

  return (
    <div className="space-y-2">
      {requests.length > 0 && (
        <div className="rounded-xl bg-sky-50 p-2 ring-1 ring-sky-200">
          <div className="px-1 text-xs font-bold tracking-wide text-sky-800 uppercase">
            Asking to join ({requests.length})
          </div>
          <ul>
            {requests.map((m) => (
              <li
                key={m.username}
                className="flex items-center gap-2 px-1 py-1.5"
              >
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {m.username}
                </span>
                <button
                  className="d-btn d-btn-primary d-btn-xs"
                  disabled={busy === m.username}
                  onClick={() => decide(m, true)}
                >
                  Approve
                </button>
                <button
                  className="d-btn d-btn-ghost d-btn-xs"
                  disabled={busy === m.username}
                  onClick={() => decide(m, false)}
                >
                  Decline
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
          Organizers
        </div>
        <ul>
          {organizers.map((m) => (
            <li
              key={m.username}
              className="flex items-center gap-2 py-1 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">
                {m.username}
                {m.username === me && (
                  <span className="text-slate-400"> (you)</span>
                )}
              </span>
              {m.username !== me && (
                <button
                  className="d-btn d-btn-ghost d-btn-xs text-rose-700"
                  disabled={busy === m.username}
                  onClick={() => decide(m, false)}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Both the club and this iPad have data: the organizer picks which to keep. */
export function ChooseDataDialog({
  snap,
  onDone,
}: {
  snap: ClubSnapshot;
  onDone: () => void;
}) {
  const players = useStore((s) => s.players);
  const history = useStore((s) => s.history);
  const theirs = fromDocs(snap.docs);
  const summary = (p: number, h: number) =>
    `${plural(p, "player")}, ${plural(h, "past session")}`;

  return (
    <div
      className="d-modal d-modal-open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="choose-data-title"
    >
      <div className="d-modal-box max-w-xl space-y-4">
        <div>
          <h2 id="choose-data-title" className="text-xl font-bold">
            Which data should {snap.club.name} use?
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            The club and this iPad have different data. Pick one to keep; the
            other is replaced. Not sure? Download a backup of this iPad&apos;s
            data first.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            className="rounded-2xl border-2 border-slate-200 p-4 text-left hover:border-teal-500"
            onClick={() => {
              takeClubData(snap);
              onDone();
            }}
          >
            <span className="block font-bold">The club&apos;s data</span>
            <span className="block text-sm text-slate-600">
              {summary(theirs.players.length, theirs.history.length)}
            </span>
            <span className="mt-2 block text-sm font-semibold text-teal-700">
              Use it on this iPad
            </span>
          </button>
          <button
            className="rounded-2xl border-2 border-slate-200 p-4 text-left hover:border-teal-500"
            onClick={() => {
              keepThisDevice(snap);
              onDone();
            }}
          >
            <span className="block font-bold">This iPad&apos;s data</span>
            <span className="block text-sm text-slate-600">
              {summary(players.length, history.length)}
            </span>
            <span className="mt-2 block text-sm font-semibold text-teal-700">
              Save it to the club
            </span>
          </button>
        </div>
        <div className="d-modal-action mt-0 flex-wrap justify-between gap-2">
          <button className="d-btn d-btn-ghost" onClick={() => exportBackup()}>
            Download backup
          </button>
          <button
            className="d-btn"
            onClick={() => {
              signOut();
              onDone();
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
