#!/usr/bin/env node
// Fail-at-end local + CI quality gate for Observatory (RTS).
// Runs typecheck, test, and build without short-circuiting, prints a summary table,
// writes reports/check-summary.json, and appends to GITHUB_STEP_SUMMARY in CI.

import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORTS_DIR = path.join(ROOT, 'reports');
const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const STEPS = [
  { name: 'typecheck', cmd: NPM_CMD, args: ['run', 'typecheck'] },
  { name: 'test', cmd: NPM_CMD, args: ['test'] },
  { name: 'build', cmd: NPM_CMD, args: ['run', 'build'] },
];

const results = [];
let failed = false;

for (const step of STEPS) {
  const start = Date.now();
  console.log(`\n==> Running ${step.name}...`);
  const res = spawnSync(step.cmd, step.args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  const durationMs = Date.now() - start;
  const ok = res.status === 0;
  if (!ok) failed = true;
  results.push({
    name: step.name,
    ok,
    exitCode: res.status ?? 1,
    durationMs,
  });
}

console.log('\n=== Observatory (RTS) Check Summary ===');
for (const r of results) {
  const icon = r.ok ? 'PASS' : 'FAIL';
  console.log(`  [${icon}] ${r.name.padEnd(14)} ${(r.durationMs / 1000).toFixed(2)}s`);
}

mkdirSync(REPORTS_DIR, { recursive: true });
const summary = {
  tool: 'rts',
  timestamp: new Date().toISOString(),
  ok: !failed,
  steps: results,
};
writeFileSync(path.join(REPORTS_DIR, 'check-summary.json'), JSON.stringify(summary, null, 2) + '\n');

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '### Observatory (RTS) Quality Gate',
    '',
    '| Step | Status | Duration |',
    '| :--- | :---: | ---: |',
    ...results.map(
      (r) => `| \`${r.name}\` | ${r.ok ? '✅ Pass' : '❌ Fail'} | ${(r.durationMs / 1000).toFixed(2)}s |`
    ),
    '',
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}

if (failed) {
  for (const r of results.filter((x) => !x.ok)) {
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::error::RTS check step "${r.name}" failed with exit code ${r.exitCode}`);
    }
  }
  process.exit(1);
}
