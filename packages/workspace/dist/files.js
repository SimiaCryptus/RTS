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
export class WorkspaceFiles {
    rootDir;
    constructor(rootDir) {
        this.rootDir = rootDir;
        fs.mkdirSync(rootDir, { recursive: true });
        for (const sub of SUBDIRS) {
            fs.mkdirSync(path.join(rootDir, sub.dir), { recursive: true });
        }
    }
    resolveSafe(relPath) {
        const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
        const full = path.resolve(this.rootDir, normalized);
        if (!full.startsWith(path.resolve(this.rootDir))) {
            throw new Error(`Path escapes workspace root: ${relPath}`);
        }
        return full;
    }
    kindForPath(relPath) {
        const norm = relPath.replace(/\\/g, '/');
        if (norm.startsWith('monitor/'))
            return 'monitor';
        if (norm.startsWith('dashboards/'))
            return 'dashboard';
        if (norm.startsWith('tags/'))
            return 'tags';
        if (norm.startsWith('config/'))
            return 'config';
        return 'analysis';
    }
    listFiles() {
        const out = [];
        for (const sub of SUBDIRS) {
            const dirPath = path.join(this.rootDir, sub.dir);
            if (!fs.existsSync(dirPath))
                continue;
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });
            for (const entry of entries) {
                if (!entry.isFile())
                    continue;
                const relPath = `${sub.dir}/${entry.name}`;
                const full = path.join(dirPath, entry.name);
                const stat = fs.statSync(full);
                const content = fs.readFileSync(full, 'utf8');
                out.push({
                    path: relPath,
                    uri: `observatory:///${relPath}`,
                    kind: sub.kind,
                    content,
                    updatedAt: stat.mtime.toISOString(),
                });
            }
        }
        return out.sort((a, b) => a.path.localeCompare(b.path));
    }
    readFile(relPath) {
        const full = this.resolveSafe(relPath);
        if (!fs.existsSync(full))
            return null;
        const stat = fs.statSync(full);
        const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
        return {
            path: norm,
            uri: `observatory:///${norm}`,
            kind: this.kindForPath(norm),
            content: fs.readFileSync(full, 'utf8'),
            updatedAt: stat.mtime.toISOString(),
        };
    }
    writeFile(relPath, content) {
        const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
        const full = this.resolveSafe(norm);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, 'utf8');
        return this.readFile(norm);
    }
    deleteFile(relPath) {
        const full = this.resolveSafe(relPath);
        if (!fs.existsSync(full))
            return false;
        fs.unlinkSync(full);
        return true;
    }
    loadTags() {
        const tagsDir = path.join(this.rootDir, 'tags');
        if (!fs.existsSync(tagsDir))
            return [];
        const tags = [];
        for (const name of fs.readdirSync(tagsDir)) {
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
        const dir = path.join(this.rootDir, 'dashboards');
        if (!fs.existsSync(dir))
            return [];
        const out = [];
        for (const name of fs.readdirSync(dir)) {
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
    saveDashboard(dashboard) {
        const filename = dashboard.sourceFile || `dashboards/${dashboard.id}.yaml`;
        const yamlStr = YAML.stringify({
            id: dashboard.id,
            title: dashboard.title,
            description: dashboard.description,
            tags: dashboard.tags,
            defaultRange: dashboard.defaultRange,
            panels: dashboard.panels,
        });
        this.writeFile(filename, yamlStr);
        return { ...dashboard, sourceFile: filename };
    }
}
export const NodeWorkspaceFiles = WorkspaceFiles;
//# sourceMappingURL=files.js.map