import { getCachedUri } from './mediaCache';

const GAP_MS = 250;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Warms the local media cache for a batch of items, one at a time with a
// small gap between each — deliberately slow so this never competes with
// whatever network/JS-thread work the user's own navigation is doing.
// Swallows individual failures so one bad item never stops the rest.
export async function warmMediaCache(items) {
  for (const item of items) {
    if (!item?.remoteUrl || !item?.id) continue;
    await getCachedUri(item).catch(() => {});
    await wait(GAP_MS);
  }
}
