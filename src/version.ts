export const APP_NAME = 'BD Rail Matrix' as const;
export const APP_VERSION = '0.0.1' as const;

export function getAppBanner(): string {
  return `${APP_NAME} v${APP_VERSION}`;
}
