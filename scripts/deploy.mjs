#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'packages', 'app-web', 'dist');
const tfDir = path.join(repoRoot, 'terraform');

const dryRun = process.argv.includes('--dry-run');
const skipBuild = process.argv.includes('--skip-build');

function run(cmd, args, opts = {}) {
  const display = `${cmd} ${args.join(' ')}`;
  if (dryRun && cmd === 'aws') {
    console.log(`[dry-run] ${display}`);
    return '';
  }
  console.log(`> ${display}`);
  return execFileSync(cmd, args, {
    cwd: repoRoot,
    stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    ...opts,
  });
}

function readTerraformOutputs() {
  const raw = execFileSync('terraform', ['output', '-json'], {
    cwd: tfDir,
    stdio: ['ignore', 'pipe', 'ignore'],
    encoding: 'utf8',
  });
  const parsed = JSON.parse(raw);
  return {
    bucket: parsed?.s3_bucket_name?.value || '',
    distId: parsed?.cloudfront_distribution_id?.value || '',
  };
}

function resolveTerraformOutputs() {
  let bucket = process.env.S3_BUCKET || '';
  let distId = process.env.CLOUDFRONT_DISTRIBUTION_ID || '';

  if ((!bucket || !distId) && fs.existsSync(tfDir)) {
    try {
      const out = readTerraformOutputs();
      bucket = bucket || out.bucket;
      distId = distId || out.distId;
    } catch {
      // Remote S3 backend may not be initialized locally yet — initialize once and retry
      if (!dryRun) {
        try {
          console.log('> terraform init -input=false (in terraform/)');
          execFileSync('terraform', ['init', '-input=false'], {
            cwd: tfDir,
            stdio: 'inherit',
            encoding: 'utf8',
          });
          const out = readTerraformOutputs();
          bucket = bucket || out.bucket;
          distId = distId || out.distId;
        } catch {
          // Fall through to CloudFront alias discovery
        }
      }
    }
  }

  if (!bucket) {
    bucket = 'rts.cognotik.com';
  }

  if (!distId) {
    if (dryRun) {
      distId = 'DRY_RUN_DISTRIBUTION_ID';
    } else {
      try {
        const cfId = execFileSync(
          'aws',
          [
            'cloudfront',
            'list-distributions',
            '--query',
            `DistributionList.Items[?Aliases.Items && contains(Aliases.Items, '${bucket}')].Id | [0]`,
            '--output',
            'text',
          ],
          { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' },
        ).trim();
        if (cfId && cfId !== 'None' && cfId !== 'null') {
          distId = cfId;
        }
      } catch {
        // Leave distId empty if lookup fails
      }
    }
  }

  return { bucket, distId };
}

function main() {
  if (!skipBuild) {
    run('npm', ['run', 'build']);
  }

  if (!fs.existsSync(distDir)) {
    throw new Error(`Build output directory not found: ${distDir}`);
  }

  const { bucket, distId } = resolveTerraformOutputs();
  console.log(`Deploying Observatory PWA to s3://${bucket} (CloudFront: ${distId || 'none'})${dryRun ? ' [DRY RUN]' : ''}`);

  // 1. Immutable hashed assets (/assets/*) — 1 year immutable cache
  const assetsDir = path.join(distDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    run('aws', [
      's3',
      'sync',
      assetsDir,
      `s3://${bucket}/assets/`,
      '--delete',
      '--cache-control',
      'public, max-age=31536000, immutable',
    ]);
  }

  // 2. Compiled semantic catalog & static fallback snapshots — 5 min cache
  for (const sub of ['catalog', 'snapshots']) {
    const subDir = path.join(distDir, sub);
    if (fs.existsSync(subDir)) {
      run('aws', [
        's3',
        'sync',
        subDir,
        `s3://${bucket}/${sub}/`,
        '--delete',
        '--cache-control',
        'public, max-age=300',
      ]);
    }
  }

  // 3. Root shell files (index.html, sw.js, manifest.webmanifest, favicons) — no-cache
  const rootFiles = [
    { name: 'index.html', contentType: 'text/html; charset=utf-8' },
    { name: 'embed.html', contentType: 'text/html; charset=utf-8' },
    { name: 'sw.js', contentType: 'application/javascript; charset=utf-8' },
    { name: 'llms.txt', contentType: 'text/plain; charset=utf-8' },
    { name: 'manifest.webmanifest', contentType: 'application/manifest+json; charset=utf-8' },
    { name: 'favicon.svg', contentType: 'image/svg+xml' },
    { name: 'favicon-32.png', contentType: 'image/png' },
    { name: 'apple-touch-icon.png', contentType: 'image/png' },
    { name: 'icon-192.png', contentType: 'image/png' },
    { name: 'icon-512.png', contentType: 'image/png' },
    { name: 'maskable-512.png', contentType: 'image/png' },
    { name: 'icon.svg', contentType: 'image/svg+xml' },
  ];

  for (const f of rootFiles) {
    const full = path.join(distDir, f.name);
    if (!fs.existsSync(full)) continue;
    run('aws', [
      's3',
      'cp',
      full,
      `s3://${bucket}/${f.name}`,
      '--content-type',
      f.contentType,
      '--cache-control',
      'no-cache, no-store, must-revalidate',
    ]);
  }

  // 4. CloudFront invalidation for shell, catalog, and snapshots
  if (distId) {
    run('aws', [
      'cloudfront',
      'create-invalidation',
      '--no-cli-pager',
      '--distribution-id',
      distId,
      '--paths',
      '/index.html',
      '/embed.html',
      '/sw.js',
      '/llms.txt',
      '/manifest.webmanifest',
      '/catalog/*',
      '/snapshots/*',
    ]);
  }

  console.log('Deployment complete.');
}

main();
