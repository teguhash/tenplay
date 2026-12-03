import type { PostHog } from 'posthog-js';

// Project API key: public by design (it can only send events, not read them).
const POSTHOG_KEY = 'phc_pbFLpVR8SgpQ7oaa2bFwYWpzCdE2PL6gUzj2dKpSjf6w';
const POSTHOG_HOST = 'https://eu.i.posthog.com';

type Props = Record<string, string | number | boolean | null | undefined>;

let client: PostHog | null = null;
let started = false;
// Events fired before the SDK finishes loading are queued, then flushed.
const queue: Array<[string, Props | undefined]> = [];

function isInstalledPwa(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari home-screen apps
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Start analytics. Only runs in production builds so local dev doesn't pollute data.
 * The SDK is loaded lazily so it never delays the app's first render.
 */
export function initAnalytics(): void {
  if (!import.meta.env.PROD || started) return;
  started = true;

  import('posthog-js')
    .then(({ default: posthog }) => {
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        // No cookies: anonymous ID lives in localStorage only.
        persistence: 'localStorage',
        // Single-page app with no URL changes: screens are tracked via trackScreen().
        capture_pageview: false,
        capture_pageleave: true,
        // Click autocapture stays on, but element text is masked so player names never leave the device.
        autocapture: true,
        mask_all_text: true,
        disable_session_recording: true,
        person_profiles: 'identified_only',
      });
      posthog.register({ installed_pwa: isInstalledPwa() });
      client = posthog;
      for (const [event, props] of queue.splice(0)) client.capture(event, props);
    })
    .catch(() => {
      // Blocked by an ad blocker or offline: analytics silently stays off.
      started = false;
      queue.length = 0;
    });
}

/** Record a named user action. Never pass player names or other personal data in props. */
export function track(event: string, props?: Props): void {
  if (client) client.capture(event, props);
  else if (started) queue.push([event, props]);
}

/** Record a screen view (the app has no URL routing, so this replaces pageviews). */
export function trackScreen(screen: string): void {
  track('$pageview', { screen });
}
