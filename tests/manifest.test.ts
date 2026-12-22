import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type ExtensionManifestShape,
  validateManifestSecurity,
} from '../src/utils/manifestValidator';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function loadProductionManifest(): ExtensionManifestShape {
  const raw = readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf-8');
  return JSON.parse(raw) as ExtensionManifestShape;
}

describe('Manifest V3 Configuration & Icon Assets', () => {
  it('passes all strict Manifest V3 security and privacy checks', () => {
    const manifest = loadProductionManifest();
    const result = validateManifestSecurity(manifest);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'scripting']);
    expect(manifest.host_permissions).toEqual([
      'https://eticket.railway.gov.bd/*',
      'https://railspaapi.shohoz.com/*',
    ]);
  });

  it('ships valid PNG icons with exact 16x16, 48x48, and 128x128 IHDR dimensions plus vector SVG', () => {
    expect(existsSync(resolve(process.cwd(), 'public/icons/icon.svg'))).toBe(true);

    for (const size of [16, 48, 128]) {
      const iconPath = resolve(process.cwd(), `public/icons/icon-${size}.png`);
      expect(existsSync(iconPath)).toBe(true);

      const buf = readFileSync(iconPath);
      expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
      expect(buf.readUInt32BE(16)).toBe(size);
      expect(buf.readUInt32BE(20)).toBe(size);
    }
  });

  it('rejects Manifest V2, empty names, invalid semver, and missing required entrypoints', () => {
    const broken: ExtensionManifestShape = {
      manifest_version: 2,
      name: '   ',
      version: '1.0',
    };
    const result = validateManifestSecurity(broken);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Manifest must target Manifest V3 (manifest_version: 3).');
    expect(result.errors).toContain('Manifest name must be non-empty.');
    expect(result.errors).toContain('Manifest version must follow semantic versioning (X.Y.Z).');
    expect(result.errors).toContain('Manifest must declare required permissions.');
    expect(result.errors).toContain('Manifest action must specify default_popup.');
    expect(result.errors).toContain('Manifest background must specify a service_worker.');
    expect(result.errors).toContain(
      'Manifest must register content_scripts for session inspection.',
    );
  });

  it('rejects excessive permissions, unauthorized external hosts, broad content matches, and unsafe CSP', () => {
    const base = loadProductionManifest();
    const compromised: ExtensionManifestShape = {
      ...base,
      permissions: ['storage', 'cookies', '<all_urls>'],
      host_permissions: ['https://eticket.railway.gov.bd/*', 'https://evil-tracker.example.com/*'],
      content_scripts: [
        {
          matches: ['https://*/*'],
          js: ['content.js'],
        },
      ],
      content_security_policy: {
        extension_pages:
          "script-src 'self' 'unsafe-eval' https://cdn.example.com; object-src 'self';",
      },
    };

    const result = validateManifestSecurity(compromised);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Disallowed permission detected: cookies');
    expect(result.errors).toContain('Disallowed permission detected: <all_urls>');
    expect(result.errors).toContain(
      'Unauthorized external host permission detected: https://evil-tracker.example.com/*',
    );
    expect(result.errors).toContain(
      'Content scripts must only match https://eticket.railway.gov.bd/*.',
    );
    expect(result.errors).toContain(
      'Manifest CSP must enforce strict local-only script-src without unsafe directives.',
    );
  });

  it('accepts valid Firefox MV3 manifest using background.scripts and gecko settings', () => {
    const base = loadProductionManifest();
    const firefoxManifest: ExtensionManifestShape = {
      ...base,
      background: {
        scripts: ['background.js'],
        type: 'module',
      },
      browser_specific_settings: {
        gecko: {
          id: 'bd-rail-matrix@hredhayxz.github.io',
          strict_min_version: '109.0',
        },
      },
    };
    const result = validateManifestSecurity(firefoxManifest);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });
});
