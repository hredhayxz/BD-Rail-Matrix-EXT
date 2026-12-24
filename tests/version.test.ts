import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { APP_NAME, APP_VERSION, getAppBanner } from '../src/version';
import { bootstrapPopup, initPopup } from '../src/popup';
import { bootstrapDashboard, initDashboard } from '../src/dashboard';
import { getServiceWorkerVersion } from '../src/background';
import { getContentScriptIdentifier } from '../src/content';

describe('Project Skeleton & Zero-Dependency Guardrails', () => {
  beforeEach(() => {
    document.body.textContent = '';
  });

  it('exposes accurate application metadata and version banner', () => {
    expect(APP_NAME).toBe('BD Rail Matrix');
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(getAppBanner()).toBe('BD Rail Matrix v0.0.2');
    expect(getServiceWorkerVersion()).toBe('0.0.2');
    expect(getContentScriptIdentifier()).toBe('BD Rail Matrix:content');
  });

  it('enforces zero external runtime dependencies in package.json', () => {
    const pkgRaw = readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8');
    const pkg = JSON.parse(pkgRaw) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies ?? {}).toEqual({});
  });

  it('initializes popup and dashboard roots cleanly and handles missing DOM/Document safely', () => {
    expect(initPopup(null)).toBe(false);
    expect(initDashboard(null)).toBe(false);
    expect(bootstrapPopup(null)).toBe(false);
    expect(bootstrapDashboard(null)).toBe(false);

    const popupRoot = document.createElement('div');
    popupRoot.id = 'popup-root';
    document.body.appendChild(popupRoot);

    const dashRoot = document.createElement('div');
    dashRoot.id = 'dashboard-root';
    document.body.appendChild(dashRoot);

    expect(initPopup()).toBe(true);
    expect(initDashboard()).toBe(true);
    expect(bootstrapPopup(document)).toBe(true);
    expect(bootstrapDashboard(document)).toBe(true);
    expect(popupRoot.dataset.app).toBe('BD Rail Matrix v0.0.2');
    expect(dashRoot.dataset.app).toBe('BD Rail Matrix v0.0.2');
  });
});
