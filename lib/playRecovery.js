// Finishes Play purchases this app started but never completed.
//
// A purchase is only "done" once the server has verified it, granted the
// content and the app has finished the transaction. If the connection
// drops between the user paying and verify returning, Play still holds a
// paid purchase that this app has never acted on: the user has been
// charged and has nothing to show for it. Google auto-refunds anything
// still unfinished after three days, so the money isn't lost — but the
// content isn't delivered either, and the app looks broken for days.
//
// Replaying those on startup closes that window, usually within seconds
// of the user next opening the app.

import { finishPlayPurchase, unfinishedPlayPurchases } from './playBilling';
import { verifyBookDownloadPlayPurchase, verifyBookPlayPurchase } from './books';
import { verifyVideoPlayPurchase } from './videos';
import { verifyCareerPlannerCreditsPlayPurchase } from './careerPlanner';

// Play product ids can't contain hyphens, so the server strips them from
// the content's UUID when naming a product (see playProductId in
// aws/lambda/play.mjs). This puts them back.
function uuidFromProductId(compact) {
  if (!/^[0-9a-f]{32}$/.test(compact)) return null;
  return [
    compact.slice(0, 8),
    compact.slice(8, 12),
    compact.slice(12, 16),
    compact.slice(16, 20),
    compact.slice(20),
  ].join('-');
}

// Works out which purchase a product id belongs to, and therefore which
// verify call finishes it. Returns null for anything unrecognised — a
// product from a newer build, say — so an unknown purchase is left in
// Play's queue for that build to handle rather than being finished here
// without the content ever being granted.
function resolvePurchase(productId) {
  const credits = /^credits_(\d+)$/.exec(productId || '');
  if (credits) {
    const rupees = Number(credits[1]);
    return {
      consumable: true,
      verify: (purchaseToken) => verifyCareerPlannerCreditsPlayPurchase(rupees, { purchaseToken }),
    };
  }

  const content = /^(book|bookdl|video)_([0-9a-f]{32})$/.exec(productId || '');
  if (!content) return null;

  const [, prefix, compact] = content;
  const id = uuidFromProductId(compact);
  if (!id) return null;

  const verifiers = {
    book: verifyBookPlayPurchase,
    bookdl: verifyBookDownloadPlayPurchase,
    video: verifyVideoPlayPurchase,
  };
  return { consumable: false, verify: (purchaseToken) => verifiers[prefix](id, { purchaseToken }) };
}

// Safe to call on every launch: a purchase already verified and finished
// never shows up here, and the server's own replay guard means a token
// that somehow is replayed grants nothing twice.
//
// Never throws — a recovery sweep failing must not stop the app starting.
// Returns how many purchases it managed to finish, for logging.
export async function recoverUnfinishedPlayPurchases() {
  let recovered = 0;

  try {
    const purchases = await unfinishedPlayPurchases();

    for (const purchase of purchases) {
      // Play keeps returning every non-consumed purchase, so a user who
      // owns twenty books gets all twenty back here on every launch.
      // Acknowledgement is what tells them apart: the server acknowledges
      // only *after* granting the content, so anything still
      // unacknowledged is exactly the set that never completed. Without
      // this the sweep would re-verify the whole library each start.
      if (purchase?.isAcknowledgedAndroid) continue;

      const resolved = resolvePurchase(purchase?.productId);
      if (!resolved || !purchase?.purchaseToken) continue;

      const { error } = await resolved.verify(purchase.purchaseToken);
      // Left unfinished on failure, deliberately: the next launch gets
      // another chance rather than the purchase being dropped for good.
      if (error) continue;

      await finishPlayPurchase(purchase, { consumable: resolved.consumable });
      recovered += 1;
    }
  } catch {
    // Startup must not depend on the store being reachable.
  }

  return recovered;
}
