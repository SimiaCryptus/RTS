function cosineSimilarity(a, b) {
    const n = Math.min(a.length, b.length);
    if (n === 0)
        return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < n; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    const den = Math.sqrt(na) * Math.sqrt(nb);
    return den > 1e-9 ? dot / den : 0;
}
/**
 * Deterministic semantic vector embedding for tags when explicit embeddings are omitted.
 * Preserves hard symbolic identity while enabling analogical neighbor discovery (Section 8).
 */
function buildSemanticVector(tag) {
    const axes = [
        'cpu compute utilization resource memory',
        'capacity pressure queue saturation autoscaling replica',
        'latency duration response tail slowness',
        'traffic requests throughput rps ingress',
        'errors failure reliability availability health',
        'event scale deploy release incident anomaly',
    ];
    const corpus = [
        tag.id,
        tag.name,
        tag.description,
        ...tag.parents,
        ...tag.roles,
        ...tag.relations.map((r) => r.target),
    ]
        .join(' ')
        .toLowerCase();
    return axes.map((axis) => {
        const words = axis.split(' ');
        let score = 0;
        for (const w of words) {
            if (corpus.includes(w))
                score += 1;
        }
        return Number((score / Math.sqrt(words.length)).toFixed(4));
    });
}
export class TagGraph {
    map = new Map();
    constructor(tags) {
        for (const t of tags) {
            const normalized = {
                ...t,
                embedding: t.embedding ?? buildSemanticVector(t),
            };
            this.map.set(t.id.toLowerCase(), normalized);
        }
    }
    list() {
        return Array.from(this.map.values());
    }
    get(id) {
        const key = id.startsWith('#') ? id.toLowerCase() : `#${id.toLowerCase()}`;
        return this.map.get(key);
    }
    getAncestors(id) {
        const visited = new Set();
        const result = [];
        const start = this.get(id);
        if (!start)
            return [];
        const walk = (t) => {
            for (const p of t.parents) {
                const parent = this.get(p);
                if (parent && !visited.has(parent.id)) {
                    visited.add(parent.id);
                    result.push(parent);
                    walk(parent);
                }
            }
        };
        walk(start);
        return result;
    }
    getChildren(id) {
        const target = this.get(id);
        if (!target)
            return [];
        const targetLower = target.id.toLowerCase();
        return this.list().filter((t) => t.parents.some((p) => p.toLowerCase() === targetLower));
    }
    getNeighbors(id, topK = 5) {
        const target = this.get(id);
        if (!target?.embedding)
            return [];
        const scored = [];
        for (const other of this.list()) {
            if (other.id === target.id || !other.embedding)
                continue;
            const sim = cosineSimilarity(target.embedding, other.embedding);
            if (sim > 0.05) {
                scored.push({ tag: other, similarity: Math.round(sim * 1000) / 1000 });
            }
        }
        return scored.sort((a, b) => b.similarity - a.similarity).slice(0, topK);
    }
}
//# sourceMappingURL=tags.js.map