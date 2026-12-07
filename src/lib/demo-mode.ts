export const DEMO_PREVIEW_HOSTNAME =
  'watchpost-web-preview-preview.up.railway.app';

export function isDemoPreviewEnabled(
  configuredFlag: string | undefined,
  hostname: string | undefined
): boolean {
  return configuredFlag === 'true' && (hostname === DEMO_PREVIEW_HOSTNAME ||
    (import.meta.env?.VITE_WINDOWS_DEMO === 'true' && hostname === '127.0.0.1'));
}
