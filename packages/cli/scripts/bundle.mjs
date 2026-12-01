#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(cliDir, '..', '..');
const entryPoint = path.join(cliDir, 'src', 'index.ts');
const rootOutFile = path.join(repoRoot, 'dist', 'observatory.cjs');
const pkgOutFile = path.join(cliDir, 'dist', 'observatory.cjs');

fs.mkdirSync(path.dirname(rootOutFile), { recursive: true });
fs.mkdirSync(path.dirname(pkgOutFile), { recursive: true });

await esbuild.build({
  entryPoints: [entryPoint],
  outfile: rootOutFile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  sourcemap: false,
  banner: {
    js: '#!/usr/bin/env node',
  },
  // Bundle all workspace & npm deps; only Node built-ins remain external.
  packages: 'bundle',
  mainFields: ['module', 'main'],
  conditions: ['node', 'import', 'default'],
  logLevel: 'info',
});

fs.chmodSync(rootOutFile, 0o755);
fs.copyFileSync(rootOutFile, pkgOutFile);
fs.chmodSync(pkgOutFile, 0o755);

const sizeKb = (fs.statSync(rootOutFile).size / 1024).toFixed(1);
console.log(`Built single-file CLI: ${path.relative(repoRoot, rootOutFile)} (${sizeKb} KB, zero runtime deps)`);
