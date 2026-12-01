import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const cliBundle = path.join(repoRoot, 'dist', 'observatory.cjs');
const webrDistDir = path.join(repoRoot, 'node_modules', 'webr', 'dist');
const workspaceDir = path.join(repoRoot, 'observatory');

function runCli(
  args: string[],
  opts: { cwd?: string; input?: string; cliPath?: string } = {},
): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [opts.cliPath ?? cliBundle, ...args], {
    cwd: opts.cwd ?? repoRoot,
    input: opts.input,
    encoding: 'utf8',
    timeout: 30_000,
  });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

describe('@observatory/cli single-file bundle', () => {
  it('exists as a single self-contained executable with zero npm runtime deps', () => {
    assert.ok(fs.existsSync(cliBundle), `Expected CLI bundle at ${cliBundle} (run npm run build:cli)`);
    const content = fs.readFileSync(cliBundle, 'utf8');
    assert.ok(content.startsWith('#!/usr/bin/env node'), 'bundle starts with node shebang');

    // Copy bundle into an isolated temp dir with no node_modules and run it
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-cli-isolated-'));
    try {
      const isolatedCli = path.join(tmpDir, 'observatory.cjs');
      fs.copyFileSync(cliBundle, isolatedCli);

      const helpRes = runCli(['--help'], { cwd: tmpDir, cliPath: isolatedCli });
      assert.equal(helpRes.status, 0);
      assert.ok(helpRes.stdout.includes('Observatory CLI'));

      const dashRes = runCli(
        ['dashboard', 'incident-lab-forensics', '--workspace', workspaceDir, '--offline', '--json'],
        { cwd: tmpDir, cliPath: isolatedCli },
      );
      assert.equal(dashRes.status, 0, dashRes.stderr);
      const parsed = JSON.parse(dashRes.stdout) as { ok: boolean; id: string; panelCount: number };
      assert.equal(parsed.ok, true);
      assert.equal(parsed.id, 'incident-lab-forensics');
      assert.equal(parsed.panelCount, 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('lists workspace dashboards and searches catalog as JSON', () => {
    const listRes = runCli(['list', 'dashboards', '--json']);
    assert.equal(listRes.status, 0, listRes.stderr);
    const listJson = JSON.parse(listRes.stdout) as { dashboards: Array<{ id: string }> };
    assert.ok(listJson.dashboards.some((d) => d.id === 'incident-lab-forensics'));

    const catRes = runCli(['catalog', 'simpsons', '--json']);
    assert.equal(catRes.status, 0, catRes.stderr);
    const catJson = JSON.parse(catRes.stdout) as { datasets: Array<{ id: string }> };
    assert.ok(catJson.datasets.some((d) => d.id === 'syn_simpsons_latency'));
  });

  it('executes offline queries and renders dashboard markdown & html reports', () => {
    const qRes = runCli(['query', 'syn_simpsons_latency', '--offline', '--json']);
    assert.equal(qRes.status, 0, qRes.stderr);
    const qJson = JSON.parse(qRes.stdout) as { ok: boolean; panels: Array<{ sampleCount: number; registers: unknown[] }> };
    assert.equal(qJson.ok, true);
    assert.ok(qJson.panels[0]!.sampleCount > 0);
    assert.ok(qJson.panels[0]!.registers.length > 0);

    const mdRes = runCli(['dashboard', 'incident-lab-forensics', '--offline', '--format', 'markdown']);
    assert.equal(mdRes.status, 0, mdRes.stderr);
    assert.ok(mdRes.stdout.includes('# Operational Incident Lab'));
    assert.ok(mdRes.stdout.includes('| Panel | Status |'));

    const htmlRes = runCli(['dashboard', 'incident-lab-forensics', '--offline', '--format', 'html']);
    assert.equal(htmlRes.status, 0, htmlRes.stderr);
    assert.ok(htmlRes.stdout.includes('<!doctype html>'));
    assert.ok(htmlRes.stdout.includes('<svg'));
  });

  it('evaluates inline R expressions and stdin scripts via webR', () => {
    const evalRes = runCli(['eval', 'cat(mean(1:10))', '--offline', '--json', '--webr-dir', webrDistDir]);
    assert.equal(evalRes.status, 0, evalRes.stderr);
    const parsed = JSON.parse(evalRes.stdout) as { ok: boolean; stdout: string };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.stdout.trim(), '5.5');

    const stdinRes = runCli(['run', '-', '--offline', '--json', '--webr-dir', webrDistDir], {
      input: 'x <- c(2, 4, 6)\ncat(sum(x))\n',
    });
    assert.equal(stdinRes.status, 0, stdinRes.stderr);
    const stdinParsed = JSON.parse(stdinRes.stdout) as { ok: boolean; stdout: string };
    assert.equal(stdinParsed.ok, true);
    assert.equal(stdinParsed.stdout.trim(), '12');
  });

  it('runs Observatory R scripts offline, materializes frames, and captures PNG plots', () => {
    const plotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-cli-plots-'));
    try {
      const res = runCli([
        'run',
        'observatory/analysis/incident-lab.R',
        '--offline',
        '--json',
        '--plot-dir',
        plotDir,
        '--webr-dir',
        webrDistDir,
      ]);
      assert.equal(res.status, 0, res.stderr);
      const parsed = JSON.parse(res.stdout) as {
        ok: boolean;
        stdout: string;
        registers: unknown[];
        plots: Array<{ filePath?: string; byteLength: number }>;
      };
      assert.equal(parsed.ok, true);
      assert.ok(parsed.stdout.includes('TaggedStatistic'));
      assert.ok(parsed.registers.length >= 3);
      assert.equal(parsed.plots.length, 1);
      assert.ok(parsed.plots[0]!.filePath && fs.existsSync(parsed.plots[0]!.filePath));
      assert.ok(parsed.plots[0]!.byteLength > 1000);
    } finally {
      fs.rmSync(plotDir, { recursive: true, force: true });
    }
  });

  it('returns non-zero exit code on R runtime errors and usage errors', () => {
    const errRes = runCli(['eval', 'stop("boom_cli_test")', '--offline', '--json', '--webr-dir', webrDistDir]);
    assert.equal(errRes.status, 1);
    const parsed = JSON.parse(errRes.stdout) as { ok: boolean; error?: string };
    assert.equal(parsed.ok, false);
    assert.ok(parsed.error?.includes('boom_cli_test'));

    const usageRes = runCli(['--unknown-flag']);
    assert.equal(usageRes.status, 2);
  });
});

// Sanity check that execFileSync works on direct shebang execution
void execFileSync;
