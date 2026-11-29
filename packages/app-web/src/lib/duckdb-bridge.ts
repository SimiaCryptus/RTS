import type { AsyncDuckDB, AsyncDuckDBConnection } from '@duckdb/duckdb-wasm';

export type DuckDBStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface DuckDBQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
}

class ObservatoryDuckDBBridge {
  private db: AsyncDuckDB | null = null;
  private conn: AsyncDuckDBConnection | null = null;
  private status: DuckDBStatus = 'idle';
  private lastError?: string;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<(status: DuckDBStatus, err?: string) => void>();

  getStatus(): { status: DuckDBStatus; error?: string } {
    return { status: this.status, error: this.lastError };
  }

  subscribe(fn: (status: DuckDBStatus, err?: string) => void): () => void {
    this.listeners.add(fn);
    fn(this.status, this.lastError);
    return () => this.listeners.delete(fn);
  }

  private setStatus(s: DuckDBStatus, err?: string): void {
    this.status = s;
    this.lastError = err;
    for (const fn of this.listeners) fn(s, err);
  }

  async init(): Promise<void> {
    if (this.status === 'ready' && this.conn) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        this.setStatus('loading');
        const duckdb = await import('@duckdb/duckdb-wasm');
        const bundles = duckdb.getJsDelivrBundles();
        const bundle = await duckdb.selectBundle(bundles);
        if (!bundle.mainWorker) {
          throw new Error('DuckDB-WASM bundle did not provide a worker URL');
        }

        const workerUrl = URL.createObjectURL(
          new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }),
        );
        const worker = new Worker(workerUrl);
        const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
        const db = new duckdb.AsyncDuckDB(logger, worker);
        await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
        URL.revokeObjectURL(workerUrl);

        const conn = await db.connect();
        this.db = db;
        this.conn = conn;
        this.setStatus('ready');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus('error', msg);
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  async querySql(sql: string): Promise<DuckDBQueryResult> {
    const started = performance.now();
    await this.init();
    if (!this.conn) throw new Error('DuckDB-WASM connection not initialized');

    const table = await this.conn.query(sql);
    const columns = table.schema.fields.map((f) => f.name);
    const rows: Array<Record<string, unknown>> = [];
    for (let i = 0; i < table.numRows; i++) {
      const row = table.get(i);
      if (row) {
        const obj: Record<string, unknown> = {};
        for (const col of columns) {
          const val = (row as Record<string, unknown>)[col];
          obj[col] = typeof val === 'bigint' ? Number(val) : val;
        }
        rows.push(obj);
      }
    }

    return {
      columns,
      rows,
      rowCount: rows.length,
      durationMs: Math.round(performance.now() - started),
    };
  }

  /**
   * Queries a remote HTTP Parquet file directly using DuckDB-WASM HTTP range requests.
   */
  async queryParquetUrl(url: string, opts: { where?: string; limit?: number } = {}): Promise<DuckDBQueryResult> {
    const escapedUrl = url.replace(/'/g, "''");
    const whereClause = opts.where ? ` WHERE ${opts.where}` : '';
    const limitClause = opts.limit ? ` LIMIT ${Math.max(1, Math.floor(opts.limit))}` : '';
    return this.querySql(`SELECT * FROM read_parquet('${escapedUrl}')${whereClause}${limitClause}`);
  }

  /**
   * Registers an uploaded CSV string in DuckDB-WASM's virtual filesystem and queries it.
   */
  async queryCsvText(filename: string, csvText: string, limit = 5000): Promise<DuckDBQueryResult> {
    await this.init();
    if (!this.db) throw new Error('DuckDB-WASM not initialized');
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    await this.db.registerFileText(safeName, csvText);
    return this.querySql(`SELECT * FROM read_csv_auto('${safeName}') LIMIT ${Math.max(1, Math.floor(limit))}`);
  }

  /**
   * Registers an uploaded binary Parquet file in DuckDB-WASM and queries it.
   */
  async queryParquetBytes(filename: string, bytes: Uint8Array, limit = 5000): Promise<DuckDBQueryResult> {
    await this.init();
    if (!this.db) throw new Error('DuckDB-WASM not initialized');
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    await this.db.registerFileBuffer(safeName, bytes);
    return this.querySql(`SELECT * FROM read_parquet('${safeName}') LIMIT ${Math.max(1, Math.floor(limit))}`);
  }
}

export const duckdbBridge = new ObservatoryDuckDBBridge();
