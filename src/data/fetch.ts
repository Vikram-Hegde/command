/* data/fetch.ts — snapshot cache plus query-scoped history search. */
import { fetchSnapshot, searchHistory, type SnapshotResponse } from '../messaging.js';
import type { DataCache } from '../types.js';

let snapshot: DataCache | null = null;
let inflight: Promise<DataCache> | null = null;
let version = 0;

function toCache(d: SnapshotResponse): DataCache {
  return {
    tabs: d.tabs || [],
    bookmarks: d.bookmarks || [],
    history: d.recentHistory || [],
    closed: d.recentlyClosed || [],
  };
}

function loadSnapshot(fresh: boolean): Promise<DataCache> {
  if (!fresh && snapshot) return Promise.resolve(snapshot);
  if (!fresh && inflight) return inflight;
  const seq = ++version;
  const p = fetchSnapshot()
    .then((d) => {
      const cache = toCache(d);
      if (seq === version) snapshot = cache;
      return cache;
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

export async function fetchData(q: string): Promise<DataCache | null> {
  try {
    // An empty query means the palette just opened (or was cleared): refresh the
    // snapshot. Typing reuses it and only queries history.
    const base = await loadSnapshot(!q);
    if (!q) return { ...base };
    try {
      const h = await searchHistory(q);
      return { ...base, history: h.results || base.history };
    } catch {
      return { ...base };
    }
  } catch {
    return null;
  }
}
