import { useState } from 'react';
import { Provider } from 'react-redux';
import App from '@/client/App';
import { ErrorBoundary } from '@/client/components/ErrorBoundary';
import { makeStore, type AppStore } from '@/client/store';

/**
 * App root shared by the client (index.tsx) and the server (entry-ssr.tsx),
 * so both render an identical tree for hydration.
 * The server passes its own store so it can stream the fetched data to the client.
 */
const Root = ({ store }: { store?: AppStore }) => {
  const [appStore] = useState(() => store ?? makeStore());
  return (
    <Provider store={appStore}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </Provider>
  );
};

export default Root;
