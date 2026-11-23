import {
  createSlice,
  miniSerializeError,
  type PayloadAction,
  type SerializedError
} from '@reduxjs/toolkit';

/**
 * One cached API response. Only settled results live in the store; in-flight
 * promises stay outside it (ApiExtra.promises) because they aren't serializable.
 */
export interface ApiEntry {
  status: 'fulfilled' | 'rejected';
  data?: unknown;
  error?: SerializedError;
  /** Date.now() when the request settled, for the cache max age */
  settledAt: number;
  /** A background refetch (stale-while-revalidate or refresh()) is running */
  refreshing?: boolean;
}

export interface ApiState {
  entries: Record<string, ApiEntry>;
}

const initialState: ApiState = { entries: {} };

const apiSlice = createSlice({
  name: 'api',
  initialState,
  reducers: {
    fulfilled(state, action: PayloadAction<{ key: string; data: unknown }>) {
      const { key, data } = action.payload;
      state.entries[key] = { status: 'fulfilled', data, settledAt: Date.now() };
    },
    rejected(state, action: PayloadAction<{ key: string; error: unknown }>) {
      const { key, error } = action.payload;
      state.entries[key] = {
        status: 'rejected',
        error: miniSerializeError(error),
        settledAt: Date.now()
      };
    },
    refreshStarted(state, action: PayloadAction<string>) {
      const entry = state.entries[action.payload];
      if (entry) entry.refreshing = true;
    },
    /** Background refetch failed: keep the old value, retry once it is maxAge old again */
    refreshFailed(state, action: PayloadAction<string>) {
      const entry = state.entries[action.payload];
      if (entry) {
        entry.refreshing = false;
        entry.settledAt = Date.now();
      }
    },
    /** Drops cached entries (all when no key) so the next render refetches them */
    invalidated(state, action: PayloadAction<string | undefined>) {
      if (action.payload === undefined) state.entries = {};
      else delete state.entries[action.payload];
    }
  },
  selectors: {
    selectEntry: (state: ApiState, key: string): ApiEntry | undefined => state.entries[key]
  }
});

export const apiActions = apiSlice.actions;
export const { selectEntry } = apiSlice.selectors;
export default apiSlice;

/** State preloaded from data the server already streamed (window.__API_DATA__) */
export function apiStateFromServer(data: Record<string, unknown> | undefined): ApiState {
  const entries: Record<string, ApiEntry> = {};
  const now = Date.now();
  for (const [key, value] of Object.entries(data ?? {})) {
    entries[key] = { status: 'fulfilled', data: value, settledAt: now };
  }
  return { entries };
}
