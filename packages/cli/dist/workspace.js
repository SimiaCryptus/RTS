import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
const SUBDIRS = [
    { dir: 'analysis', kind: 'analysis' },
    { dir: 'monitor', kind: 'monitor' },
    { dir: 'dashboards', kind: 'dashboard' },
    { dir: 'tags', kind: 'tags' },
    { dir: 'config', kind: 'config' },
];
function looksLikeWorkspace(dir) {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
        return false;
    return (fs.existsSync(path.join(dir, 'dashboards')) ||
        fs.existsSync(path.join(dir, 'analysis')) ||
        fs.existsSync(path.join(dir, 'tags')));
}
/**
 * Finds the Observatory workspace directory without mutating the filesystem.
 * Checks explicit `--workspace`, `OBSERVATORY_WORKSPACE_DIR`, `./observatory`,
 * cwd itself, and walks up parent directories looking for `observatory/`.
 */
export function resolveWorkspaceDir(explicitDir) {
    if (explicitDir) {
        const resolved = path.resolve(explicitDir);
        if (!fs.existsSync(resolved)) {
            throw new Error(`Workspace directory not found: ${resolved}`);
        }
        return resolved;
    }
    if (process.env.OBSERVATORY_WORKSPACE_DIR) {
        const resolved = path.resolve(process.env.OBSERVATORY_WORKSPACE_DIR);
        if (fs.existsSync(resolved))
            return resolved;
    }
    let cur = path.resolve(process.cwd());
    for (let i = 0; i < 8; i++) {
        const child = path.join(cur, 'observatory');
        if (looksLikeWorkspace(child))
            return child;
        if (looksLikeWorkspace(cur))
            return cur;
        const parent = path.dirname(cur);
        if (parent === cur)
            break;
        cur = parent;
    }
    return null;
}
export class ReadOnlyWorkspace {
    rootDir;
    constructor(rootDir) {
        this.rootDir = rootDir;
    }
    listFiles(kindFilter) {
        if (!this.rootDir)
            return [];
        const out = [];
        for (const sub of SUBDIRS) {
            if (kindFilter && kindFilter !== 'all' && sub.kind !== kindFilter)
                continue;
            const dirPath = path.join(this.rootDir, sub.dir);
            if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory())
                continue;
            for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
                if (!entry.isFile())
                    continue;
                const relPath = `${sub.dir}/${entry.name}`;
                const full = path.join(dirPath, entry.name);
                const stat = fs.statSync(full);
                out.push({
                    path: relPath,
                    uri: `observatory:///${relPath}`,
                    kind: sub.kind,
                    content: fs.readFileSync(full, 'utf8'),
                    updatedAt: stat.mtime.toISOString(),
                });
            }
        }
        return out.sort((a, b) => a.path.localeCompare(b.path));
    }
    loadTags() {
        if (!this.rootDir)
            return [];
        const tagsDir = path.join(this.rootDir, 'tags');
        if (!fs.existsSync(tagsDir))
            return [];
        const tags = [];
        for (const name of fs.readdirSync(tagsDir).sort()) {
            if (!name.endsWith('.yaml') && !name.endsWith('.yml'))
                continue;
            const raw = fs.readFileSync(path.join(tagsDir, name), 'utf8');
            const parsed = YAML.parse(raw);
            if (Array.isArray(parsed))
                tags.push(...parsed);
            else if (parsed?.tags && Array.isArray(parsed.tags))
                tags.push(...parsed.tags);
        }
        return tags;
    }
    loadDashboards() {
        if (!this.rootDir)
            return [];
        const dir = path.join(this.rootDir, 'dashboards');
        if (!fs.existsSync(dir))
            return [];
        const out = [];
        for (const name of fs.readdirSync(dir).sort()) {
            if (!name.endsWith('.yaml') && !name.endsWith('.yml'))
                continue;
            const raw = fs.readFileSync(path.join(dir, name), 'utf8');
            const parsed = YAML.parse(raw);
            if (parsed && parsed.id) {
                out.push({ ...parsed, sourceFile: `dashboards/${name}` });
            }
        }
        return out;
    }
    loadDashboardByIdOrPath(target) {
        // 1. Direct file path (relative to cwd or absolute)
        const directPath = path.resolve(target);
        if (fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
            const raw = fs.readFileSync(directPath, 'utf8');
            const parsed = YAML.parse(raw);
            if (!parsed || !parsed.id || !Array.isArray(parsed.panels)) {
                throw new Error(`Invalid dashboard YAML file: ${directPath}`);
            }
            return { ...parsed, sourceFile: target };
        }
        // 2. Relative to workspace root
        if (this.rootDir) {
            const wsPath = path.resolve(this.rootDir, target);
            if (fs.existsSync(wsPath) && fs.statSync(wsPath).isFile()) {
                const raw = fs.readFileSync(wsPath, 'utf8');
                const parsed = YAML.parse(raw);
                if (!parsed || !parsed.id || !Array.isArray(parsed.panels)) {
                    throw new Error(`Invalid dashboard YAML file: ${wsPath}`);
                }
                return { ...parsed, sourceFile: target };
            }
        }
        // 3. Match by dashboard ID or filename stem
        const dashboards = this.loadDashboards();
        const match = dashboards.find((d) => d.id === target ||
            d.id.toLowerCase() === target.toLowerCase() ||
            d.sourceFile === target ||
            d.sourceFile === `dashboards/${target}` ||
            d.sourceFile === `dashboards/${target}.yaml`);
        if (match)
            return match;
        const available = dashboards.map((d) => d.id).join(', ');
        throw new Error(`Dashboard not found: "${target}".` +
            (available ? ` Available dashboards: ${available}` : ' No workspace dashboards directory found.'));
    }
    resolveScriptPath(target) {
        const direct = path.resolve(target);
        if (fs.existsSync(direct) && fs.statSync(direct).isFile())
            return direct;
        if (this.rootDir) {
            for (const candidate of [
                path.resolve(this.rootDir, target),
                path.resolve(this.rootDir, 'analysis', target),
                path.resolve(this.rootDir, 'analysis', `${target}.R`),
                path.resolve(this.rootDir, 'monitor', target),
                path.resolve(this.rootDir, 'monitor', `${target}.R`),
            ]) {
                if (fs.existsSync(candidate) && fs.statSync(candidate).isFile())
                    return candidate;
            }
        }
        throw new Error(`R script not found: ${target}`);
    }
}
//# sourceMappingURL=workspace.js.map