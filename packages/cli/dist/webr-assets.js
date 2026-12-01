import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
export const WEBR_VERSION = '0.4.4';
const WEBR_TARBALL_URL = `https://registry.npmjs.org/webr/-/webr-${WEBR_VERSION}.tgz`;
function isValidWebRDir(dir) {
    return (fs.existsSync(path.join(dir, 'webr-worker.js')) &&
        fs.existsSync(path.join(dir, 'R.wasm')) &&
        fs.existsSync(path.join(dir, 'R.js')));
}
function findNodeModulesWebR(startDir) {
    let cur = path.resolve(startDir);
    for (let i = 0; i < 12; i++) {
        const candidate = path.join(cur, 'node_modules', 'webr', 'dist');
        if (isValidWebRDir(candidate))
            return candidate;
        const parent = path.dirname(cur);
        if (parent === cur)
            break;
        cur = parent;
    }
    return null;
}
export function getDefaultWebRCacheDir() {
    const base = process.env.XDG_CACHE_HOME ||
        (process.platform === 'win32'
            ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
            : path.join(os.homedir(), '.cache'));
    return path.join(base, 'observatory', 'webr', `v${WEBR_VERSION}`);
}
/**
 * Minimal zero-dependency POSIX/USTAR tar extractor for unpacking webR's
 * `package/dist/` assets from the npm tarball into the local cache directory.
 */
function extractWebRDistFromTar(tarBuf, targetDir) {
    let offset = 0;
    let extracted = 0;
    let longPath = null;
    const shouldExtract = (rel) => {
        if (!rel || rel.endsWith('.map'))
            return false;
        if (rel === 'webr-worker.js' ||
            rel === 'R.js' ||
            rel === 'R.wasm' ||
            rel === 'libRblas.so' ||
            rel === 'libRlapack.so') {
            return true;
        }
        return rel.startsWith('vfs/');
    };
    while (offset + 512 <= tarBuf.length) {
        const header = tarBuf.subarray(offset, offset + 512);
        // Two zero blocks mark EOF
        let allZero = true;
        for (let i = 0; i < 512; i++) {
            if (header[i] !== 0) {
                allZero = false;
                break;
            }
        }
        if (allZero)
            break;
        const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
        const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
        const sizeStr = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
        const size = sizeStr ? parseInt(sizeStr, 8) : 0;
        const typeFlag = String.fromCharCode(header[156] ?? 0);
        offset += 512;
        const dataEnd = offset + size;
        const paddedSize = Math.ceil(size / 512) * 512;
        if (typeFlag === 'L') {
            // GNU long filename
            longPath = tarBuf.subarray(offset, dataEnd).toString('utf8').replace(/\0.*$/, '');
            offset += paddedSize;
            continue;
        }
        const fullName = longPath ?? (rawPrefix ? `${rawPrefix}/${rawName}` : rawName);
        longPath = null;
        if ((typeFlag === '0' || typeFlag === '\0') && fullName.startsWith('package/dist/')) {
            const rel = fullName.slice('package/dist/'.length);
            if (shouldExtract(rel)) {
                const dest = path.resolve(targetDir, rel);
                if (!dest.startsWith(path.resolve(targetDir) + path.sep)) {
                    throw new Error(`Refusing to extract path outside target dir: ${rel}`);
                }
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.writeFileSync(dest, tarBuf.subarray(offset, dataEnd));
                extracted++;
            }
        }
        offset += paddedSize;
    }
    return extracted;
}
async function downloadWebRAssets(cacheDir, quiet) {
    if (!quiet) {
        process.stderr.write(`[observatory] Downloading webR v${WEBR_VERSION} runtime to ${cacheDir}...\n`);
    }
    const resp = await fetch(WEBR_TARBALL_URL);
    if (!resp.ok) {
        throw new Error(`Failed to download webR v${WEBR_VERSION} (${resp.status} ${resp.statusText}) from ${WEBR_TARBALL_URL}`);
    }
    const gzipped = Buffer.from(await resp.arrayBuffer());
    const tarBuf = zlib.gunzipSync(gzipped);
    const tmpDir = `${cacheDir}.tmp-${process.pid}-${Date.now()}`;
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
        const count = extractWebRDistFromTar(tarBuf, tmpDir);
        if (count === 0 || !isValidWebRDir(tmpDir)) {
            throw new Error(`Downloaded webR tarball did not contain expected runtime files (extracted ${count})`);
        }
        fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
        if (fs.existsSync(cacheDir)) {
            fs.rmSync(cacheDir, { recursive: true, force: true });
        }
        fs.renameSync(tmpDir, cacheDir);
    }
    catch (err) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        throw err;
    }
    if (!quiet) {
        process.stderr.write(`[observatory] webR v${WEBR_VERSION} cached at ${cacheDir}\n`);
    }
    return cacheDir;
}
/**
 * Resolves a local directory containing webR's runtime assets (`webr-worker.js`,
 * `R.js`, `R.wasm`, `vfs/`). Checks explicit flag/env, local `node_modules/webr/dist`,
 * persistent user cache, and finally auto-bootstraps from npm if network is allowed.
 */
export async function resolveWebRAssetsDir(options = {}) {
    if (options.webrDir) {
        const resolved = path.resolve(options.webrDir);
        if (!isValidWebRDir(resolved)) {
            throw new Error(`Invalid --webr-dir (missing webr-worker.js / R.wasm / R.js): ${resolved}`);
        }
        return resolved;
    }
    if (process.env.OBSERVATORY_WEBR_DIR) {
        const resolved = path.resolve(process.env.OBSERVATORY_WEBR_DIR);
        if (isValidWebRDir(resolved))
            return resolved;
    }
    // Check local node_modules walking up from cwd and from CLI binary directory
    const fromCwd = findNodeModulesWebR(process.cwd());
    if (fromCwd)
        return fromCwd;
    if (process.argv[1]) {
        const fromBin = findNodeModulesWebR(path.dirname(path.resolve(process.argv[1])));
        if (fromBin)
            return fromBin;
    }
    const cacheDir = getDefaultWebRCacheDir();
    if (isValidWebRDir(cacheDir))
        return cacheDir;
    if (options.allowNetwork === false) {
        throw new Error(`webR runtime assets not found locally and --offline is set. ` +
            `Provide --webr-dir <path>, set OBSERVATORY_WEBR_DIR, or run once with network enabled to cache webR v${WEBR_VERSION} at ${cacheDir}.`);
    }
    return downloadWebRAssets(cacheDir, Boolean(options.quiet));
}
//# sourceMappingURL=webr-assets.js.map