import { resolve, dirname } from 'node:path';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

async function runBuild() {
  // Pass 1: Build HTML pages (popup + dashboard) and MV3 background service worker
  await build({
    root: rootDir,
    configFile: false,
    plugins: [tailwindcss()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      minify: true,
      modulePreload: false,
      rollupOptions: {
        input: {
          popup: resolve(rootDir, 'popup.html'),
          dashboard: resolve(rootDir, 'dashboard.html'),
          background: resolve(rootDir, 'src/background.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) =>
            chunkInfo.name === 'background' ? 'background.js' : 'assets/[name].js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]',
          manualChunks(id) {
            if (id.includes('trains.json')) {
              return 'trains-data';
            }
            return undefined;
          },
        },
      },
    },
  });

  // Pass 2: Build MV3 content script as a self-contained IIFE without external imports
  await build({
    root: rootDir,
    configFile: false,
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      target: 'es2022',
      sourcemap: false,
      minify: true,
      lib: {
        entry: resolve(rootDir, 'src/content.ts'),
        name: 'BDRailMatrixContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
    },
  });

  // Print transparent JS bundle size report
  const jsFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = resolve(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (entry.endsWith('.js')) {
        const rawBuf = readFileSync(full);
        jsFiles.push({
          file: full.replace(`${resolve(rootDir, 'dist')}/`, ''),
          bytes: rawBuf.length,
          gzipBytes: gzipSync(rawBuf).length,
        });
      }
    }
  };
  walk(resolve(rootDir, 'dist'));

  let coreJsBytes = 0;
  let coreJsGzipBytes = 0;
  for (const item of jsFiles) {
    if (!item.file.includes('trains-data')) {
      coreJsBytes += item.bytes;
      coreJsGzipBytes += item.gzipBytes;
    }
  }

  console.log('\n=== BD Rail Matrix Bundle Report ===');
  for (const item of jsFiles) {
    console.log(
      `  ${item.file.padEnd(26)} ${(item.bytes / 1024).toFixed(2).padStart(6)} KB  (gzip: ${(item.gzipBytes / 1024).toFixed(2)} KB)`,
    );
  }
  console.log(
    `  Core JS Total (excl. data): ${(coreJsBytes / 1024).toFixed(2)} KB  (gzip: ${(coreJsGzipBytes / 1024).toFixed(2)} KB)\n`,
  );
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
