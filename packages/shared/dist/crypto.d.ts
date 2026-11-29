/**
 * Browser- and Node-safe deterministic hashing & UUID utilities.
 * Zero dependency on `node:crypto` so all analytical packages bundle cleanly into the PWA.
 */
/**
 * Synchronous, isomorphic SHA-256 hex digest (UTF-8 encoded input).
 */
export declare function sha256Hex(input: string): string;
export declare function shortHash(input: string, length?: number): string;
export declare function randomId(): string;
//# sourceMappingURL=crypto.d.ts.map