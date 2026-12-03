import { pingServerHealth } from './api';

const RETRY_DELAYS_MS = [500, 1000, 2000, 4000, 8000];
const STEADY_RETRY_DELAY_MS = 8000;
// How long to keep trying before reporting the backend as down. Generous
// enough to cover the worst realistic cold path (an Aurora Serverless
// resume plus a Lambda cold start, ~15-20s) with room for a couple of
// retries on top, but bounded: the previous version retried forever by
// design, which meant a device that simply could not reach the API sat on
// the splash screen until IntroAnimation's 45s anti-deadlock timer fired
// and then dropped the user into an app where every request failed with no
// explanation. A Play reviewer on a throttled network sees that as a
// broken app. Giving up lets App.js show a real "can't connect / retry"
// screen instead.
const GIVE_UP_AFTER_MS = 25000;

function delayFor(attempt) {
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? STEADY_RETRY_DELAY_MS;
}

// Pings /health until it succeeds, the deadline passes, or
// `cancelledRef.current` flips true (component unmounted). Returns whether
// the backend answered. `onAttempt` fires before each attempt so the splash
// screen can reflect that something is actively happening.
export async function waitForBackendHealthy(cancelledRef, onAttempt, giveUpAfterMs = GIVE_UP_AFTER_MS) {
  const deadline = Date.now() + giveUpAfterMs;
  let attempt = 0;
  for (;;) {
    if (cancelledRef.current) return false;
    onAttempt?.(attempt);
    const healthy = await pingServerHealth();
    if (healthy) return true;
    if (cancelledRef.current) return false;
    const wait = delayFor(attempt);
    // Stop once another full attempt couldn't finish before the deadline,
    // rather than starting one we'd abandon partway.
    if (Date.now() + wait >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, wait));
    attempt += 1;
  }
}
