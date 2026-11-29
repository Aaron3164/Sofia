/**
 * Safe localStorage utilities that prevent QuotaExceededError crashes
 * and keep enough headroom (~2 MB) so Supabase Auth session tokens never fail to persist.
 */

const PROTECTED_KEY_PREFIXES = ['sb-', 'supabase', 'theme', 'aura_fs_nodes', 'sofia_'];
const PROTECTED_EXACT_KEYS = new Set([
  'theme',
  'sofia_error_book',
  'sofia_preferred_voice',
  'sofia_game_tour_completed',
  'sofia_game_tour_active',
  'cookie_consent',
]);

function isProtectedKey(key: string): boolean {
  if (PROTECTED_EXACT_KEYS.has(key)) return true;
  return PROTECTED_KEY_PREFIXES.some((p) => key.startsWith(p) && !key.startsWith('sofia_synthesis_history'));
}

/**
 * Estimates total UTF-16 byte usage of localStorage.
 */
export function getLocalStorageUsageBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) || '';
      total += (k.length + v.length) * 2;
    }
  } catch {
    return 0;
  }
  return total;
}

/**
 * Frees space in localStorage by stripping heavy cached PDF text (`extractedContent`)
 * from `aura_subject_*` entries and evicting oldest non-essential cache keys.
 * Never touches Supabase Auth (`sb-*`) or user preferences.
 */
export function freeLocalStorageSpace(targetBytesToFree = 1_500_000, excludeKey?: string): void {
  try {
    let freed = 0;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== excludeKey && !isProtectedKey(k)) {
        keys.push(k);
      }
    }

    // Pass 1: Strip heavy `extractedContent` & `naiveAttachments` from cached `aura_subject_*`
    // (those are safely persisted in Supabase Cloud and re-fetched when opening a course).
    for (const k of keys) {
      if (freed >= targetBytesToFree) break;
      if (!k.startsWith('aura_subject_')) continue;
      try {
        const raw = localStorage.getItem(k);
        if (!raw || raw.length < 4000) continue;
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.extractedContent || parsed.naiveAttachments)) {
          const { extractedContent, naiveAttachments, ...slim } = parsed;
          const next = JSON.stringify(slim);
          if (next.length < raw.length) {
            localStorage.setItem(k, next);
            freed += (raw.length - next.length) * 2;
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    }

    if (freed >= targetBytesToFree) return;

    // Pass 2: Evict largest cache keys (MCQ corrections/answers/pins, synthesis history, old subjects)
    const evictable = keys
      .filter((k) =>
        k.startsWith('aura_mcq_') ||
        k.startsWith('aura_subject_') ||
        k.startsWith('subject_data_') ||
        k === 'sofia_synthesis_history'
      )
      .map((k) => ({ key: k, size: (localStorage.getItem(k)?.length || 0) * 2 }))
      .sort((a, b) => b.size - a.size);

    for (const item of evictable) {
      if (freed >= targetBytesToFree) break;
      localStorage.removeItem(item.key);
      freed += item.size;
    }
  } catch (err) {
    console.warn('[Storage] Error while freeing localStorage space:', err);
  }
}

/**
 * Safely writes to localStorage. If QuotaExceededError occurs, automatically
 * evicts heavy cache entries and retries once without ever crashing the UI.
 */
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    const isQuotaError =
      err?.name === 'QuotaExceededError' ||
      err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      String(err?.message || '').toLowerCase().includes('quota');

    if (isQuotaError) {
      console.warn(`[Storage] QuotaExceededError on "${key}". Cleaning old cache...`);
      freeLocalStorageSpace(Math.max(1_500_000, value.length * 2 + 500_000), key);
      try {
        localStorage.setItem(key, value);
        return true;
      } catch {
        // If a single payload is too large for localStorage, fail gracefully without crashing React
        console.warn(`[Storage] Could not persist "${key}" even after cleanup (size=${value.length}).`);
        return false;
      }
    }

    console.warn(`[Storage] Failed to set "${key}":`, err);
    return false;
  }
}

/**
 * Proactive startup cleanup: keeps localStorage under 3.0 MB so Supabase Auth
 * session refreshes never hit the ~5 MB browser quota and log the user out.
 */
export function ensureStorageHeadroom(): void {
  const usage = getLocalStorageUsageBytes();
  if (usage > 3_000_000) {
    console.warn(`[Storage] High localStorage usage (${(usage / 1_000_000).toFixed(2)} MB). Pruning old cache to protect auth session.`);
    freeLocalStorageSpace(usage - 2_000_000);
  }
}

