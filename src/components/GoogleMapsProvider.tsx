import {
  createContext,
  type ReactNode,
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
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const GoogleMapsConfigContext =
  createContext<GoogleMapsConfigContextValue | null>(null);

const BUILD_TIME_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const GOOGLE_MAPS_LIBRARIES = ['places', 'marker'];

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

  useEffect(() => {
    if (BUILD_TIME_API_KEY || !isAuthenticated) {
      setIsLoadingKey(false);
      return;
    }

    let cancelled = false;
    setIsLoadingKey(true);
    setConfigError(null);

    authedFetch('/api/maps/client-config')
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          apiKey?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error || `Could not reach the Google Maps config endpoint (HTTP ${res.status}).`
          );
        }
        return data;
      })
      .then((data) => {
        if (!cancelled) {
          const key = data.apiKey?.trim() || null;
          setApiKey(key);
          setConfigError(
            key ? null : 'The server returned no Google Maps API key.'
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setApiKey(null);
          setConfigError(
            err instanceof Error
              ? err.message
              : 'Unable to load the Google Maps configuration from the server.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingKey(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authedFetch]);

  const contextValue = useMemo<GoogleMapsConfigContextValue>(
    () => ({ apiKey, isLoadingKey, configError, authedFetch }),
    [apiKey, isLoadingKey, configError, authedFetch]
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
  const { apiKey, isLoadingKey, configError } = useGoogleMapsConfig();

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
