import type { Tag } from '@observatory/shared';
export declare class TagGraph {
    private map;
    constructor(tags: Tag[]);
    list(): Tag[];
    get(id: string): Tag | undefined;
    getAncestors(id: string): Tag[];
    getChildren(id: string): Tag[];
    getNeighbors(id: string, topK?: number): Array<{
        tag: Tag;
        similarity: number;
    }>;
}
//# sourceMappingURL=tags.d.ts.map