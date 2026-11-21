function classifyExpression(code) {
    if (/\bmonitor\s*\(/.test(code))
        return 'monitor';
    if (/\banomaly\s*\(/.test(code))
        return 'anomaly';
    if (/\bbaseline\s*\(/.test(code))
        return 'baseline';
    if (/\bregister\s*\(/.test(code))
        return 'register';
    if (/\bevents\s*\(/.test(code))
        return 'event';
    if (/\b(plot|view)\s*\(/.test(code))
        return 'plot';
    if (/\b(metrics|traces)\s*\(/.test(code))
        return 'metric';
    if (/\|\>/.test(code))
        return 'transform';
    return 'other';
}
function extractTags(code) {
    const tags = new Set();
    const re = /["'](#[-a-zA-Z0-9_]+)["']/g;
    let m;
    while ((m = re.exec(code)) !== null) {
        tags.add(m[1]);
    }
    return Array.from(tags);
}
/**
 * Extracts named top-level R expressions (`name <- ...`) across all workspace `.R` files
 * and compiles a topological Dependency DAG (Section 18).
 */
export function buildDependencyGraph(files) {
    const nodesMap = new Map();
    for (const file of files) {
        if (!file.path.endsWith('.R'))
            continue;
        const lines = file.content.split(/\r?\n/);
        let currentName = null;
        let currentLine = 1;
        let buffer = [];
        let parenDepth = 0;
        const flush = () => {
            if (!currentName)
                return;
            const code = buffer.join('\n').trim();
            nodesMap.set(currentName, {
                id: currentName,
                filePath: file.path,
                line: currentLine,
                code,
                dependencies: [],
                dependents: [],
                tags: extractTags(code),
                kind: classifyExpression(code),
            });
            currentName = null;
            buffer = [];
            parenDepth = 0;
        };
        for (let i = 0; i < lines.length; i++) {
            const raw = lines[i];
            const trimmed = raw.trim();
            if (!trimmed || trimmed.startsWith('#')) {
                if (currentName && parenDepth === 0 && !buffer[buffer.length - 1]?.trim().endsWith('|>')) {
                    flush();
                }
                continue;
            }
            const assignMatch = /^([a-zA-Z][a-zA-Z0-9_.]*)\s*(?:<-|=)\s*(.+)$/.exec(trimmed);
            if (assignMatch && parenDepth === 0 && !trimmed.startsWith('function')) {
                flush();
                currentName = assignMatch[1];
                currentLine = i + 1;
                buffer = [raw];
            }
            else if (currentName) {
                buffer.push(raw);
            }
            // Track open parens/braces for multi-line piped expressions
            for (const ch of trimmed) {
                if (ch === '(' || ch === '{')
                    parenDepth++;
                else if (ch === ')' || ch === '}')
                    parenDepth = Math.max(0, parenDepth - 1);
            }
        }
        flush();
    }
    const allNames = Array.from(nodesMap.keys());
    const edges = [];
    for (const node of nodesMap.values()) {
        // Strip strings and lhs symbol before scanning identifier references
        const rhs = node.code.replace(/^[^<=]+(?:<-|=)/, '').replace(/"[^"]*"|'[^']*'/g, '');
        const deps = new Set();
        for (const candidate of allNames) {
            if (candidate === node.id)
                continue;
            const identRe = new RegExp(`\\b${candidate.replace('.', '\\.')}\\b`);
            if (identRe.test(rhs)) {
                deps.add(candidate);
            }
        }
        node.dependencies = Array.from(deps);
        for (const d of node.dependencies) {
            edges.push({ from: d, to: node.id });
            nodesMap.get(d)?.dependents.push(node.id);
        }
    }
    // Kahn's topological sort
    const inDegree = new Map();
    for (const n of nodesMap.values()) {
        inDegree.set(n.id, n.dependencies.length);
    }
    const queue = [];
    for (const [id, deg] of inDegree.entries()) {
        if (deg === 0)
            queue.push(id);
    }
    const topologicalOrder = [];
    while (queue.length > 0) {
        const id = queue.shift();
        topologicalOrder.push(id);
        const node = nodesMap.get(id);
        if (!node)
            continue;
        for (const depOf of node.dependents) {
            const nextDeg = (inDegree.get(depOf) ?? 1) - 1;
            inDegree.set(depOf, nextDeg);
            if (nextDeg === 0)
                queue.push(depOf);
        }
    }
    // Append any cyclic leftovers deterministically
    for (const id of allNames) {
        if (!topologicalOrder.includes(id))
            topologicalOrder.push(id);
    }
    return {
        nodes: Array.from(nodesMap.values()),
        edges,
        topologicalOrder,
    };
}
//# sourceMappingURL=dag.js.map