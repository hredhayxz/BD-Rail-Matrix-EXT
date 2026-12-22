import { UI_STORAGE_KEYS } from '../config/apiConfig';
import type { ThemeMode } from '../types/rail';

export interface ThemeStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function resolveInitialTheme(
  storage: ThemeStorageAdapter | null = globalThis.localStorage ?? null,
  prefersDark: boolean = false,
): ThemeMode {
  try {
    const saved = storage?.getItem(UI_STORAGE_KEYS.theme);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Fall back gracefully when localStorage is unavailable
  }
  return prefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(
  theme: ThemeMode,
  doc: Document | null = globalThis.document ?? null,
  storage: ThemeStorageAdapter | null = globalThis.localStorage ?? null,
): ThemeMode {
  if (doc?.documentElement) {
    doc.documentElement.classList.toggle('dark', theme === 'dark');
    doc.documentElement.dataset.theme = theme;
  }

  try {
    storage?.setItem(UI_STORAGE_KEYS.theme, theme);
  } catch {
    // Ignore storage quota or sandbox errors
  }

  return theme;
}

export function toggleDocumentTheme(
  doc: Document | null = globalThis.document ?? null,
  storage: ThemeStorageAdapter | null = globalThis.localStorage ?? null,
): ThemeMode {
  const isCurrentlyDark = doc?.documentElement.classList.contains('dark') ?? false;
  const nextTheme: ThemeMode = isCurrentlyDark ? 'light' : 'dark';
  return applyThemeToDocument(nextTheme, doc, storage);
}
