import { useEffect, useState, type ReactNode } from 'react';
import {
  EllipsisVertical,
  Share,
  SquarePlus,
  Smartphone,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'tenplay:a2hs-dismissed';

// Chrome/Edge/Android fire this once, often before the Home page mounts,
// so capture it at module load and share it with any mounted card.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    listeners.forEach((notify) => notify());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    listeners.forEach((notify) => notify());
  });
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export type Platform = 'ios' | 'android' | 'other';

export function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const isIPadOS =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isIPadOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function AddToHomeScreen() {
  const [standalone] = useState(isStandalone);
  const [platform] = useState(detectPlatform);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [canPrompt, setCanPrompt] = useState(() => deferredPrompt !== null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const notify = () => setCanPrompt(deferredPrompt !== null);
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  }, []);

  if (standalone || dismissed) return null;

  const handleAdd = async () => {
    if (deferredPrompt) {
      const event = deferredPrompt;
      await event.prompt();
      const { outcome } = await event.userChoice;
      deferredPrompt = null;
      setCanPrompt(false);
      if (outcome === 'accepted') setDismissed(true);
      return;
    }
    setGuideOpen(true);
  };

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Storage unavailable: hide for this visit only.
    }
    setDismissed(true);
  };

  return (
    <>
      <div className="relative rounded-2xl border border-lime-300/70 bg-lime-50 p-4 shadow-xs">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss add to home screen tip"
          className="absolute top-2.5 right-2.5 rounded-lg p-1.5 text-stone-400 hover:bg-lime-100 hover:text-stone-600"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-start gap-3.5 pr-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-lime-300">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-emerald-950">
              Add Tenplay to your Home Screen
            </div>
            <p className="mt-0.5 text-xs text-stone-600">
              Open it like an app, full screen, right from courtside.
            </p>
            <button
              type="button"
              onClick={handleAdd}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-lime-200 transition hover:bg-emerald-800 active:scale-[0.98]"
            >
              <SquarePlus className="h-4 w-4" />
              {canPrompt ? 'Install App' : 'Show Me How'}
            </button>
          </div>
        </div>
      </div>

      {guideOpen && (
        <InstallGuideModal
          platform={platform}
          onClose={() => setGuideOpen(false)}
        />
      )}
    </>
  );
}

interface Step {
  icon: ReactNode;
  text: ReactNode;
}

export function InstallGuideModal({
  platform,
  onClose,
}: {
  platform: Platform;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const steps: Step[] =
    platform === 'ios'
      ? [
          {
            icon: <Share className="h-5 w-5" />,
            text: (
              <>
                Tap the <b>Share</b> button in Safari's toolbar.
              </>
            ),
          },
          {
            icon: <SquarePlus className="h-5 w-5" />,
            text: (
              <>
                Scroll down and tap <b>Add to Home Screen</b>.
              </>
            ),
          },
          {
            icon: <span className="text-xs font-black">Add</span>,
            text: (
              <>
                Tap <b>Add</b> in the top-right corner.
              </>
            ),
          },
        ]
      : [
          {
            icon: <EllipsisVertical className="h-5 w-5" />,
            text: (
              <>
                Open your browser's <b>menu</b> (⋮ or ⋯).
              </>
            ),
          },
          {
            icon: <SquarePlus className="h-5 w-5" />,
            text: (
              <>
                Tap <b>Add to Home screen</b> or <b>Install app</b>.
              </>
            ),
          },
          {
            icon: <span className="text-xs font-black">OK</span>,
            text: <>Confirm to add the Tenplay icon.</>,
          },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="a2hs-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-emerald-800" />
            <h2 id="a2hs-title" className="text-base font-bold text-stone-900">
              Add to Home Screen
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="space-y-3 px-5 py-5">
          {steps.map((step, i) => (
            <li key={i} className="flex items-center gap-3.5">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-emerald-900">
                {step.icon}
                <span className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-900 text-[10px] font-black text-lime-300">
                  {i + 1}
                </span>
              </div>
              <p className="text-sm text-stone-700">{step.text}</p>
            </li>
          ))}
        </ol>

        {platform === 'ios' && (
          <p className="mx-5 mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Only works in <b>Safari</b>. In Chrome on iPhone, tap the Share
            button in the address bar instead.
          </p>
        )}

        <div className="border-t border-stone-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-emerald-900 py-3 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
