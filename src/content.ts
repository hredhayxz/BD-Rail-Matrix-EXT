import { APP_NAME } from './version';

export function getContentScriptIdentifier(): string {
  return `${APP_NAME}:content`;
}
