import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import { apiActions } from '@/client/store/apiSlice';
import type { ApiExtra, RootState, TrackedPromise } from '@/client/store/index';

type ApiThunk<R> = ThunkAction<R, RootState, ApiExtra, UnknownAction>;

function fulfilled<T>(value: T): TrackedPromise<T> {
  const promise = Promise.resolve(value) as TrackedPromise<T>;
  promise.status = 'fulfilled';
  promise.value = value;
  return promise;
}

/** Data the server streamed into the page (see dehydrateApi), so hydration doesn't refetch */
function serverData(key: string): { value: unknown } | undefined {
  if (typeof window === 'undefined') return undefined;
  const data = window.__API_DATA__;
  return data && key in data ? { value: data[key] } : undefined;
}

/** Drops streamed server data too, or serverData() would return the stale value */
function dropServerData(key?: string) {
  if (typeof window === 'undefined' || !window.__API_DATA__) return;
  if (key === undefined) window.__API_DATA__ = {};
  else delete window.__API_DATA__[key];
}

/**
 * Returns the request promise for key, starting fetcher() if none exists yet.
 * The same promise comes back on every render, so React's use() can suspend on it.
 * The settled result is written to the store asynchronously, never during render.
 */
export const loadApi =
  <T>(key: string, fetcher: () => Promise<T>): ApiThunk<TrackedPromise<T>> =>
  (dispatch, getState, extra) => {
    extra.fetchers.set(key, fetcher);
    const existing = extra.promises.get(key);
    if (existing) return existing as TrackedPromise<T>;

    let promise: TrackedPromise<T>;
    const entry = getState().api.entries[key];
    const server = serverData(key);

    if (entry?.status === 'fulfilled') {
      // Preloaded into the store (makeStore)
      promise = fulfilled(entry.data as T);
    } else if (server) {
      // Streamed after the store was created
      promise = fulfilled(server.value as T);
      queueMicrotask(() => {
        if (extra.promises.get(key) === promise) {
          dispatch(apiActions.fulfilled({ key, data: server.value }));
        }
      });
    } else {
      const tracked = fetcher() as TrackedPromise<T>;
      tracked.status = 'pending';
      tracked.then(
        (value) => {
          tracked.status = 'fulfilled';
          tracked.value = value;
          // Skip if the entry was invalidated meanwhile
          if (extra.promises.get(key) === tracked) dispatch(apiActions.fulfilled({ key, data: value }));
        },
        (reason) => {
          tracked.status = 'rejected';
          tracked.reason = reason;
          if (extra.promises.get(key) === tracked) dispatch(apiActions.rejected({ key, error: reason }));
        }
      );
      promise = tracked;
    }

    extra.promises.set(key, promise as TrackedPromise<unknown>);
    return promise;
  };

/**
 * Refetches one fulfilled entry in the background. The old value stays in the
 * store (and on screen) until the new one arrives; on failure the old value is kept.
 */
const refetch =
  (key: string): ApiThunk<Promise<void>> =>
  async (dispatch, getState, extra) => {
    const fetcher = extra.fetchers.get(key);
    const current = extra.promises.get(key);
    if (!fetcher || !current) return;

    dispatch(apiActions.refreshStarted(key));
    try {
      const value = await fetcher();
      // Skip if the entry was invalidated or replaced meanwhile
      if (extra.promises.get(key) !== current) return;
      extra.promises.set(key, fulfilled(value));
      dispatch(apiActions.fulfilled({ key, data: value }));
    } catch {
      if (extra.promises.get(key) === current) dispatch(apiActions.refreshFailed(key));
    }
  };

/** Stale-while-revalidate: refetches key when its value is older than maxAge ms */
export const revalidateApi =
  (key: string, maxAge: number): ApiThunk<void> =>
  (dispatch, getState) => {
    const entry = getState().api.entries[key];
    if (entry?.status !== 'fulfilled' || entry.refreshing) return;
    if (Date.now() - entry.settledAt <= maxAge) return;
    void dispatch(refetch(key));
  };

/** Drops cached entries (all when no key) so the next render refetches them */
export const invalidateApi =
  (key?: string): ApiThunk<void> =>
  (dispatch, _getState, extra) => {
    if (key === undefined) extra.promises.clear();
    else extra.promises.delete(key);
    dropServerData(key);
    dispatch(apiActions.invalidated(key));
  };

/**
 * Manual refresh: refetches key (all keys when omitted) keeping the current data on screen.
 * Failed or still-loading entries are dropped instead, so they refetch on the next render.
 */
export const refreshApi =
  (key?: string): ApiThunk<Promise<void>> =>
  async (dispatch, getState, extra) => {
    const keys = key === undefined ? [...extra.promises.keys()] : [key];
    await Promise.all(
      keys.map((k) => {
        const entry = getState().api.entries[k];
        if (entry?.status === 'fulfilled') return dispatch(refetch(k));
        dispatch(invalidateApi(k));
        return undefined;
      })
    );
  };

/**
 * cache: false. Counts mounted users of key and drops the entry once the last one
 * unmounts. Returns the unmount callback.
 */
export const retainApi =
  (key: string): ApiThunk<() => void> =>
  (dispatch, _getState, extra) => {
    extra.refs.set(key, (extra.refs.get(key) ?? 0) + 1);
    return () => {
      const count = (extra.refs.get(key) ?? 1) - 1;
      if (count > 0) {
        extra.refs.set(key, count);
        return;
      }
      extra.refs.delete(key);
      // Deferred so an immediate remount (StrictMode, moved component) keeps the entry
      setTimeout(() => {
        if (!extra.refs.has(key)) dispatch(invalidateApi(key));
      }, 0);
    };
  };

/** Marks key as cache: false during render, so the server never streams it */
export const markSkipDehydrate =
  (key: string): ApiThunk<void> =>
  (_dispatch, _getState, extra) => {
    extra.skipDehydrate.add(key);
  };

/**
 * <script> tags that copy newly fulfilled entries into window.__API_DATA__.
 * Keys already in `sent` are skipped; failed requests are left for the client to retry.
 * Keys used with cache: false are never sent.
 */
export const dehydrateApi =
  (sent: Set<string>): ApiThunk<string> =>
  (_dispatch, getState, extra) => {
    let html = '';
    for (const [key, entry] of Object.entries(getState().api.entries)) {
      if (sent.has(key) || extra.skipDehydrate.has(key) || entry.status !== 'fulfilled') continue;
      sent.add(key);
      // Escape "<" so the JSON can't close the <script> tag
      const js = `(window.__API_DATA__=window.__API_DATA__||{})[${JSON.stringify(key)}]=${JSON.stringify(entry.data) ?? 'undefined'}`;
      html += `<script>${js.replace(/</g, '\\u003c')}</script>`;
    }
    return html;
  };
