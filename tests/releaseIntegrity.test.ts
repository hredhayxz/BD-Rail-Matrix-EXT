import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../src/version';

describe('Release Pipeline & Version Synchronization Integrity', () => {
  it('keeps package.json, public/manifest.json, and APP_VERSION strictly synchronized', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8')) as {
      version: string;
      author: string;
    };
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf-8'),
    ) as { version: string; author: string };

    expect(pkg.version).toBe(APP_VERSION);
    expect(manifest.version).toBe(APP_VERSION);
    expect(pkg.author).toBe('hredhayxz');
    expect(manifest.author).toBe('hredhayxz');
  });

  it('ships both CI and automated GitHub Release workflows with zip artifact packaging', () => {
    const ciPath = resolve(process.cwd(), '.github/workflows/ci.yml');
    const releasePath = resolve(process.cwd(), '.github/workflows/release.yml');

    expect(existsSync(ciPath)).toBe(true);
    expect(existsSync(releasePath)).toBe(true);

    const ciYaml = readFileSync(ciPath, 'utf-8');
    const releaseYaml = readFileSync(releasePath, 'utf-8');

    expect(ciYaml).toContain('npm run typecheck');
    expect(ciYaml).toContain('npm run lint');
    expect(ciYaml).toContain('npm run test:coverage');
    expect(ciYaml).toContain('npm run build');

    expect(releaseYaml).toContain('npm run verify');
    expect(releaseYaml).toContain('CHROME_DIR="bd-rail-matrix-chrome-edge-brave-v${VERSION}"');
    expect(releaseYaml).toContain('FIREFOX_DIR="bd-rail-matrix-firefox-v${VERSION}"');
    expect(releaseYaml).toContain('zip -r -9 "${CHROME_ZIP}" "${CHROME_DIR}"');
    expect(releaseYaml).toContain('zip -r -9 "${FIREFOX_ZIP}" "${FIREFOX_DIR}"');
    expect(releaseYaml).toContain('gh release create');
  });
});
