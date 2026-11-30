export function notifyMapsQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function isMapsQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const record = err as {
      status?: unknown;
      code?: unknown;
      message?: unknown;
      quotaExceeded?: unknown;
    };
    if (record.quotaExceeded === true) return true;
    if (record.status === 429 || record.status === 'RESOURCE_EXHAUSTED' || record.status === 'OVER_QUERY_LIMIT') {
      return true;
    }
    if (record.code === 'RESOURCE_EXHAUSTED' || record.code === 429) {
      return true;
    }
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : JSON.stringify(err);
  const lower = message.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('over_query_limit') ||
    lower.includes('overquotamaperror') ||
    lower.includes('quotaexceedederror') ||
    lower.includes('quota exceeded')
  );
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat},${lng}`
  )}`;
}

export function buildGoogleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
