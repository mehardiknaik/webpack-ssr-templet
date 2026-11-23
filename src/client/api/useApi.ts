import { use, useCallback, useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/client/store';
import { selectEntry } from '@/client/store/apiSlice';
import {
  loadApi,
  markSkipDehydrate,
  refreshApi,
  retainApi,
  revalidateApi
} from '@/client/store/apiThunks';

export interface UseApiOptions {
  /**
   * How long the result stays cached:
   * - true (default): for the whole session, until refresh() / invalidateApi
   * - false: until the last component using the key unmounts; the next mount refetches
   * - number: max age in ms. An older value is still returned while it refetches in the
   *   background, then consumers re-render with the new value (stale-while-revalidate)
   */
  cache?: boolean | number;

  /**
   * true: return the request promise instead of suspending, e.g. to pass it to a child
   * that calls use() on it
   */
  asPromise?: boolean;
}

/**
 * Suspends until fetcher() resolves. Wrap the caller in <Suspense>.
 * Results live in the Redux store (api slice). See UseApiOptions.cache for how long.
 */
export function useApi<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: UseApiOptions & { asPromise: true }
): Promise<T>;
export function useApi<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: UseApiOptions & { asPromise?: false }
): T;
export function useApi<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: UseApiOptions
): T | Promise<T>;
export function useApi<T>(
  key: string,
  fetcher: () => Promise<T>,
  { cache = true, asPromise = false }: UseApiOptions = {}
): T | Promise<T> {
  const dispatch = useAppDispatch();
  const entry = useAppSelector((state) => selectEntry(state, key));

  // cache: false -> drop the entry once no mounted component uses the key
  useEffect(() => {
    if (cache !== false) return;
    return dispatch(retainApi(key));
  }, [dispatch, key, cache]);

  // cache: number -> refetch in the background once the value is older than maxAge
  useEffect(() => {
    if (typeof cache === 'number') dispatch(revalidateApi(key, cache));
  });

  // cache: false -> the server doesn't stream this data; the client fetches it itself
  if (cache === false) dispatch(markSkipDehydrate(key));

  const promise = dispatch(loadApi(key, fetcher));
  if (asPromise) return promise;
  // Read from the store when settled, so refreshes re-render with the new value
  if (entry?.status === 'fulfilled') return entry.data as T;
  return use(promise as Promise<T>);
}

/**
 * Manual refresh for cached API data.
 * refresh('users') refetches one key; refresh() refetches everything.
 * The current data stays on screen while the new request loads.
 */
export function useApiRefresh(): { refresh: (key?: string) => Promise<void>; isRefreshing: boolean } {
  const dispatch = useAppDispatch();
  const [pending, setPending] = useState(0);

  const refresh = useCallback(
    async (key?: string) => {
      setPending((n) => n + 1);
      try {
        await dispatch(refreshApi(key));
      } finally {
        setPending((n) => n - 1);
      }
    },
    [dispatch]
  );

  return { refresh, isRefreshing: pending > 0 };
}
