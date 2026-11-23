import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector, useStore } from 'react-redux';
import apiSlice, { apiStateFromServer } from '@/client/store/apiSlice';

/** Promise fields React's use() reads: a settled promise returns without suspending */
export type TrackedPromise<T> = Promise<T> & {
  status?: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
  reason?: unknown;
};

/**
 * Non-serializable state kept beside the store (thunk extra argument):
 * request promises for Suspense, fetchers for refresh(), mount counts for cache: false.
 */
export interface ApiExtra {
  promises: Map<string, TrackedPromise<unknown>>;
  fetchers: Map<string, () => Promise<unknown>>;
  refs: Map<string, number>;
  /** Keys used with cache: false; never streamed to the client */
  skipDehydrate: Set<string>;
}

const rootReducer = combineReducers({
  [apiSlice.reducerPath]: apiSlice.reducer
});

export type RootState = ReturnType<typeof rootReducer>;

/**
 * One store per server request, one per browser session.
 * The client preloads whatever the server already streamed into window.__API_DATA__.
 */
export function makeStore(preloadedState?: Partial<RootState>) {
  const extra: ApiExtra = { promises: new Map(), fetchers: new Map(), refs: new Map(), skipDehydrate: new Set() };
  const state =
    preloadedState ??
    (typeof window !== 'undefined' ? { api: apiStateFromServer(window.__API_DATA__) } : undefined);

  return configureStore({
    reducer: rootReducer,
    preloadedState: state,
    middleware: (getDefault) => getDefault({ thunk: { extraArgument: extra } })
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
export const useAppStore = useStore.withTypes<AppStore>();
