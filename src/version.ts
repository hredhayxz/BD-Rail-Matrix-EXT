export const APP_NAME = 'BD Rail Matrix' as const;
export const APP_VERSION = '1.0.0' as const;

export function getAppBanner(): string {
  return `${APP_NAME} v${APP_VERSION}`;
}
