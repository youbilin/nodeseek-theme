/* ==========================================================================
   Shared Sparse-Window Comment Pagination Helpers

   Handles non-contiguous comment page windows cleanly when a user jumps
   directly to the last page (e.g. loadedPages = [1, 50] out of 50) or jumps
   to a notification target page (e.g. [1, 32] out of 50):
     - Downward pagination (`getNextUnloadedPage`) ONLY advances past the
       highest loaded page (`maxLoaded + 1`), so reaching the bottom of page 50
       NEVER triggers background auto-loading of skipped pages 2..49.
     - Upward pagination (`getPrevUnloadedPage`) walks backward from
       `maxLoaded - 1` down to page 2 so users can load earlier pages on demand.
     - `getCommentPageGap` identifies the exact skipped page range directly
       above the jumped-to window so UI can render an inline gap divider right
       where floors jump (e.g. between #10 and #491).
   ========================================================================== */

export interface CommentPageGap {
  /** First skipped page (>= 2). */
  fromPage: number;
  /** Last skipped page (immediately below the high window). */
  toPage: number;
  /** Total number of skipped pages in this gap. */
  count: number;
  /** Next page to fetch when user clicks "load earlier" (equals `toPage`). */
  nextUpPage: number;
}

/**
 * Returns the next unloaded page strictly AFTER the highest loaded page,
 * or `null` once the final page has been loaded.
 */
export function getNextUnloadedPage(
  loadedPages: readonly number[],
  totalPages: number
): number | null {
  if (totalPages <= 1) return null;
  if (loadedPages.length === 0) return 1;
  let maxLoaded = 1;
  for (const p of loadedPages) {
    if (p > maxLoaded) maxLoaded = p;
  }
  return maxLoaded < totalPages ? maxLoaded + 1 : null;
}

/**
 * Returns the highest unloaded page strictly BELOW `maxLoaded` (and >= 2),
 * or `null` when all pages from 1..maxLoaded are already loaded.
 */
export function getPrevUnloadedPage(
  loadedPages: readonly number[],
  totalPages: number
): number | null {
  if (totalPages <= 1 || loadedPages.length === 0) return null;
  const loadedSet = new Set(loadedPages);
  let maxLoaded = 1;
  for (const p of loadedPages) {
    if (p > maxLoaded) maxLoaded = p;
  }
  for (let p = Math.min(maxLoaded - 1, totalPages); p >= 2; p--) {
    if (!loadedSet.has(p)) return p;
  }
  return null;
}

/**
 * Computes the contiguous unloaded page gap directly below the high-page
 * window so the UI can display e.g. `中间省略第 2 – 49 页 · 加载第 49 页 ↑`
 * right at the floor discontinuity.
 */
export function getCommentPageGap(
  loadedPages: readonly number[],
  totalPages: number
): CommentPageGap | null {
  const nextUpPage = getPrevUnloadedPage(loadedPages, totalPages);
  if (nextUpPage === null) return null;
  const loadedSet = new Set(loadedPages);
  let fromPage = nextUpPage;
  while (fromPage > 2 && !loadedSet.has(fromPage - 1)) {
    fromPage--;
  }
  return {
    fromPage,
    toPage: nextUpPage,
    count: nextUpPage - fromPage + 1,
    nextUpPage,
  };
}

/**
 * Returns `true` when `floorIndex` belongs to a page AFTER `gap.toPage`,
 * marking the exact point where the inline gap divider should appear.
 */
export function isFloorAfterGap(
  floorIndex: number,
  gap: Pick<CommentPageGap, 'toPage'>,
  commentsPerPage = 10
): boolean {
  const perPage = Math.max(1, Math.floor(commentsPerPage || 10));
  return floorIndex > gap.toPage * perPage;
}
