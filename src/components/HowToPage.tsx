import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Database,
  Flag,
  Layers,
  LayoutGrid,
  ListOrdered,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { InstallGuideModal, detectPlatform } from './AddToHomeScreen';

interface HowToPageProps {
  onBackHome: () => void;
  onStartNewSession: () => void;
}

interface Section {
  id: string;
  title: string;
  icon: ReactNode;
  body: ReactNode;
}

function Ui({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-md bg-stone-100 px-1.5 py-0.5 font-bold whitespace-nowrap text-emerald-950">
      {children}
    </span>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-stone-700">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-lime-500" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

const quickStart: ReactNode[] = [
  <>
    Tap <Ui>Start New Session</Ui> on the Home screen.
  </>,
  <>
    Pick <Ui>Singles</Ui> or <Ui>Doubles</Ui>, set the number of courts, and
    add everyone's names.
  </>,
  <>
    Tap <Ui>Start Tennis Session</Ui>. Tenplay fills the courts with fair
    matchups.
  </>,
  <>
    When a match ends, tap <Ui>Finish Match</Ui>. The next match is lined up
    for you.
  </>,
  <>
    At the end of the day, tap <Ui>Finish</Ui> to see the winners.
  </>,
];

const sections: Section[] = [
  {
    id: 'setup',
    title: 'Setting up a session',
    icon: <Users className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            <b>Singles</b> needs at least 2 players. <b>Doubles</b> needs at
            least 4.
          </>,
          <>
            For doubles, choose <Ui>Randomized</Ui> to mix partners each match
            (avoiding repeats), or <Ui>Fixed Partners</Ui> to keep pairs
            together all session.
          </>,
          <>
            Add several players at once by separating names with commas.
            Names you've used before are suggested as you type.
          </>,
          <>
            Giving the session a name is optional, but makes it easier to
            find later in Past Sessions.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'courts',
    title: 'Running the courts',
    icon: <LayoutGrid className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Use the <b>+ / −</b> buttons beside each team to keep the game
            and point score. Scoring is optional; you can finish a match
            without it.
          </>,
          <>
            Tap <Ui>Finish Match</Ui> when a match ends. With{' '}
            <Ui>Auto-next: ON</Ui>, the next match starts on that court right
            away.
          </>,
          <>
            Tap any player's name on a court to swap them with someone who is
            waiting.
          </>,
          <>
            <Ui>Reroll</Ui> brings in different players when someone waiting
            has played as few games, otherwise it reshuffles the teams.{' '}
            <Ui>Hold</Ui> pauses
            an unfinished match and keeps its score for later.{' '}
            <Ui>Cancel</Ui> clears the match without counting it.
          </>,
          <>
            Empty court? Tap <Ui>Assign Next Match</Ui> on it, or{' '}
            <Ui>Fill Open Courts</Ui> to fill them all.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'flow',
    title: 'Independent courts vs rounds',
    icon: <Sparkles className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            <b>Independent</b>: each court gets its next match as soon as it
            finishes. Best when courts finish at different times.
          </>,
          <>
            <b>Rounds</b>: everyone waits until all courts finish, then you
            tap <Ui>Start Round</Ui>. Best for organised play.
          </>,
          <>
            You can switch between them at any time during the session.
          </>,
          <>
            The <b>Upcoming</b> list previews the next matches. Tap{' '}
            <Ui>Shuffle Upcoming</Ui> if you want different matchups.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'players',
    title: 'Players arriving and leaving',
    icon: <Users className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Someone arrived late? Tap <Ui>Add Player</Ui>. They get a fair
            starting point, so they join the rotation without jumping the
            queue or sitting out for ages.
          </>,
          <>
            Taking a break? Tap the <b>pause</b> button next to their name.
            They're skipped until you tap it again.
          </>,
          <>
            More courts free up? Tap <Ui>Add Court</Ui>. You can remove courts
            too.
          </>,
          <>
            The <b>fairness</b> badge in the Players list shows the spread of
            games played, so you can see everyone is getting court time.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'history',
    title: 'Fixing mistakes',
    icon: <ListOrdered className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Finished a match by accident? Tap <Ui>Undo Last</Ui> in Match
            History to put it back on court.
          </>,
          <>
            Tap the pencil on any past match to correct its score or winner.
          </>,
          <>
            <Ui>Copy Summary</Ui> copies the results so you can paste them into
            your group chat.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'multiple',
    title: 'Running several sessions',
    icon: <Layers className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Tap the <Ui>Home</Ui> button at the top left of a session to leave
            it. It keeps running exactly as it was.
          </>,
          <>
            Start another session from Home, e.g. a second group on other
            courts or a sparring match next to a regular one.
          </>,
          <>
            Every session in progress shows under <b>Running Sessions</b> on
            Home. Tap one to switch to it.
          </>,
          <>
            Ending one session saves only that one to Past Sessions. The others
            keep running.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'finish',
    title: 'Ending a session',
    icon: <Flag className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Tap <Ui>Finish</Ui> at the top, then{' '}
            <Ui>End Session &amp; Show Winners</Ui>.
          </>,
          <>
            You'll see the podium and full standings: wins, losses, win %, and
            point difference.
          </>,
          <>
            Every finished session is saved in <b>Past Sessions</b> on the
            Home screen.
          </>,
        ]}
      />
    ),
  },
  {
    id: 'data',
    title: 'Your data & other devices',
    icon: <Database className="h-5 w-5" />,
    body: (
      <Bullets
        items={[
          <>
            Everything is saved on this device only. There's no account and
            nothing is uploaded.
          </>,
          <>
            Closed the browser mid-session? Just reopen Tenplay. All your
            running sessions are still there.
          </>,
          <>
            To move a session to another phone, open <Ui>Import / Backup</Ui>{' '}
            and tap <Ui>Copy Transfer Link</Ui>, then open that link on the
            other phone.
          </>,
          <>
            Download a backup file now and then, in case this device's browser
            data gets cleared.
          </>,
        ]}
      />
    ),
  },
];

export function HowToPage({ onBackHome, onStartNewSession }: HowToPageProps) {
  const [installOpen, setInstallOpen] = useState(false);
  const [platform] = useState(detectPlatform);

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      <header className="sticky top-0 z-20 bg-emerald-950 pt-[env(safe-area-inset-top)] text-white shadow-sm">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-4 py-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </button>
          <h1 className="flex items-center gap-1.5 text-base font-bold">
            <BookOpen className="h-4 w-4 text-lime-300" />
            How to Use
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-6">
        {/* Quick start */}
        <section className="rounded-2xl bg-emerald-900 p-5 text-white shadow-md">
          <h2 className="text-lg font-extrabold text-lime-200">
            Quick start
          </h2>
          <p className="mt-0.5 text-xs text-emerald-100/90">
            Your first session in about a minute.
          </p>
          <ol className="mt-4 space-y-3">
            {quickStart.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-lime-300 text-xs font-black text-emerald-950">
                  {i + 1}
                </span>
                <span className="text-emerald-50 [&_span]:bg-emerald-800 [&_span]:text-lime-100">
                  {step}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={onStartNewSession}
            className="mt-5 w-full rounded-xl bg-lime-300 py-3 text-sm font-extrabold text-emerald-950 transition hover:bg-lime-200 active:scale-[0.99]"
          >
            Start a Session
          </button>
        </section>

        {/* Jump links */}
        <nav aria-label="Topics" className="flex flex-wrap gap-2 pt-1">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#howto-${s.id}`}
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById(`howto-${s.id}`)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 transition hover:border-emerald-300 hover:text-emerald-900"
            >
              {s.title}
            </a>
          ))}
        </nav>

        {sections.map((s) => (
          <section
            key={s.id}
            id={`howto-${s.id}`}
            className="scroll-mt-20 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
          >
            <h2 className="mb-3.5 flex items-center gap-2.5 text-base font-extrabold text-stone-900">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-emerald-900">
                {s.icon}
              </span>
              {s.title}
            </h2>
            {s.body}
          </section>
        ))}

        {/* Install tip */}
        <section className="flex items-start gap-3.5 rounded-2xl border border-lime-300/70 bg-lime-50 p-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-lime-300">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-emerald-950">
              Tip: add Tenplay to your Home Screen
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              It opens full screen like an app, so it's one tap away at the
              courts.
            </p>
            <button
              type="button"
              onClick={() => setInstallOpen(true)}
              className="mt-3 rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-lime-200 transition hover:bg-emerald-800"
            >
              Show Me How
            </button>
          </div>
        </section>
      </main>

      {installOpen && (
        <InstallGuideModal
          platform={platform}
          onClose={() => setInstallOpen(false)}
        />
      )}
    </div>
  );
}
