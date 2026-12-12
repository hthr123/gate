import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';

interface GoogleMapsConfigContextValue {
  apiKey: string | null;
  isLoadingKey: boolean;
  configError: string | null;
  /** True only when the last fetch attempt itself failed (auth hiccup, network
   * blip, server 5xx) rather than succeeding with "no key configured". Used to
   * decide whether the fallback UI should offer a Retry button or point at
   * the env var instructions instead. */
  isTransientError: boolean;
  retryLoadingKey: () => void;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const GoogleMapsConfigContext =
  createContext<GoogleMapsConfigContextValue | null>(null);

const BUILD_TIME_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const GOOGLE_MAPS_LIBRARIES = ['places', 'marker'];

// Right after sign-in, a freshly minted Firebase ID token can be rejected by
// the server for a moment (clock-skew/propagation timing), even though the
// same token succeeds a few seconds later for every other endpoint. Without
// a retry, that one-shot config fetch would wrongly and permanently convince
// the UI that the Maps API key itself is missing or invalid for the rest of
// the session.
const CONFIG_FETCH_RETRY_DELAYS_MS = [1000, 2000, 4000];

interface GoogleMapsProviderProps {
  isAuthenticated: boolean;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  children: ReactNode;
}

export function GoogleMapsProvider({
  isAuthenticated,
  authedFetch,
  children,
}: GoogleMapsProviderProps) {
  const [apiKey, setApiKey] = useState<string | null>(
    BUILD_TIME_API_KEY || null
  );
  const [isLoadingKey, setIsLoadingKey] = useState<boolean>(
    !BUILD_TIME_API_KEY && isAuthenticated
  );
  const [configError, setConfigError] = useState<string | null>(null);
  const [isTransientError, setIsTransientError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (BUILD_TIME_API_KEY || !isAuthenticated) {
      setIsLoadingKey(false);
      return;
    }

    let cancelled = false;
    setIsLoadingKey(true);
    setConfigError(null);
    setIsTransientError(false);

    const attempt = async (attemptIndex: number): Promise<void> => {
      try {
        const res = await authedFetch('/api/maps/client-config');
        const data = (await res.json().catch(() => ({}))) as {
          apiKey?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error || `Could not reach the Google Maps config endpoint (HTTP ${res.status}).`
          );
        }
        if (cancelled) return;
        const key = data.apiKey?.trim() || null;
        setApiKey(key);
        setConfigError(
          key ? null : 'The server returned no Google Maps API key.'
        );
        setIsTransientError(false);
        setIsLoadingKey(false);
      } catch (err) {
        if (cancelled) return;
        const delay = CONFIG_FETCH_RETRY_DELAYS_MS[attemptIndex];
        if (delay !== undefined) {
          // Likely a transient hiccup (e.g. a freshly issued auth token
          // rejected right at sign-in) - back off and try again rather than
          // permanently reporting the key itself as broken.
          setTimeout(() => {
            if (!cancelled) void attempt(attemptIndex + 1);
          }, delay);
          return;
        }
        setApiKey(null);
        setConfigError(
          err instanceof Error
            ? err.message
            : 'Unable to load the Google Maps configuration from the server.'
        );
        setIsTransientError(true);
        setIsLoadingKey(false);
      }
    };

    void attempt(0);

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authedFetch, retryNonce]);

  const retryLoadingKey = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  const contextValue = useMemo<GoogleMapsConfigContextValue>(
    () => ({ apiKey, isLoadingKey, configError, isTransientError, retryLoadingKey, authedFetch }),
    [apiKey, isLoadingKey, configError, isTransientError, retryLoadingKey, authedFetch]
  );

  return (
    <GoogleMapsConfigContext.Provider value={contextValue}>
      {apiKey ? (
        <APIProvider
          apiKey={apiKey}
          libraries={GOOGLE_MAPS_LIBRARIES}
          language="en"
        >
          {children}
        </APIProvider>
      ) : (
        children
      )}
    </GoogleMapsConfigContext.Provider>
  );
}

export function useGoogleMapsConfig(): GoogleMapsConfigContextValue {
  const ctx = useContext(GoogleMapsConfigContext);
  if (!ctx) {
    throw new Error(
      'useGoogleMapsConfig must be used within a GoogleMapsProvider'
    );
  }
  return ctx;
}

interface GoogleMapsApiBoundaryProps {
  children: ReactNode;
  /** Shown only while the key is still loading. Do not reuse this for the
   * error case below — it would mask the real reason the map failed to load. */
  loadingFallback?: ReactNode;
  /** Shown only once loading has finished and no usable key was found. */
  fallback?: ReactNode;
}

export function GoogleMapsApiBoundary({
  children,
  loadingFallback,
  fallback,
}: GoogleMapsApiBoundaryProps) {
  const { apiKey, isLoadingKey, configError, isTransientError, retryLoadingKey } = useGoogleMapsConfig();

  if (isLoadingKey) {
    return (
      <>
        {loadingFallback ?? (
          <div className="flex items-center justify-center h-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
            Loading Google Maps...
          </div>
        )}
      </>
    );
  }

  if (!apiKey) {
    if (isTransientError) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 h-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          <span>Could not load the map just now ({configError}).</span>
          <button
            type="button"
            onClick={retryLoadingKey}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      );
    }
    return (
      <>
        {fallback ?? (
          <div className="flex flex-col items-center justify-center gap-1 h-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>
              {configError ??
                'Google Maps API key is not active in this runtime.'}
            </span>
            <span className="text-slate-400 dark:text-slate-500">
              Set GOOGLE_MAPS_API_KEY (or VITE_GOOGLE_MAPS_API_KEY) in the server's environment and restart.
            </span>
          </div>
        )}
      </>
    );
  }

  return <>{children}</>;
}
