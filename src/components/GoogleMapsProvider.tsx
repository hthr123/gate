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

  useEffect(() => {
    if (BUILD_TIME_API_KEY || !isAuthenticated) {
      setIsLoadingKey(false);
      return;
    }

    let cancelled = false;
    setIsLoadingKey(true);

    authedFetch('/api/maps/client-config')
      .then((res) => res.json() as Promise<{ apiKey?: string }>)
      .then((data) => {
        if (!cancelled) {
          setApiKey(data.apiKey?.trim() || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiKey(null);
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
    () => ({ apiKey, isLoadingKey, authedFetch }),
    [apiKey, isLoadingKey, authedFetch]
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
  fallback?: ReactNode;
}

export function GoogleMapsApiBoundary({
  children,
  fallback,
}: GoogleMapsApiBoundaryProps) {
  const { apiKey, isLoadingKey } = useGoogleMapsConfig();

  if (isLoadingKey) {
    return (
      <>
        {fallback ?? (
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
          <div className="flex items-center justify-center h-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Google Maps API key is not active in this runtime. Restart the app server if you just enabled Google Maps.
          </div>
        )}
      </>
    );
  }

  return <>{children}</>;
}
