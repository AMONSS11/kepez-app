import pg from "pg";

export type Row = Record<string, unknown>;
export type Queryable = {
  query<T extends object = Row>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>;
};

/** PostgreSQL error codes the application reacts to. */
export const PG = {
  uniqueViolation: "23505",
  foreignKeyViolation: "23503",
  serialization: "40001",
  deadlock: "40P01",
} as const;

export function isPgError(e: unknown, code: string, constraint?: string): boolean {
  const err = e as { code?: unknown; constraint?: unknown } | null;
  return typeof err === "object" && err?.code === code && (constraint === undefined || err.constraint === constraint);
}

export class Db implements Queryable {
  readonly #pool: InstanceType<typeof pg.Pool>;

  constructor(connectionString: string, max = 10) {
    this.#pool = new pg.Pool({ connectionString, max });
    // A dropped idle connection must not take the whole server down.
    this.#pool.on("error", (e: Error) =>
      console.error(JSON.stringify({ level: "error", msg: "database connection lost", error: e.message })),
    );
  }

  async query<T extends object = Row>(text: string, params?: unknown[]) {
    const res = await this.#pool.query(text, params);
    return { rows: res.rows as T[], rowCount: res.rowCount };
  }

  /** Runs `work` in one transaction, retrying when PostgreSQL asks for it. */
  async tx<T>(work: (q: Queryable) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const client = await this.#pool.connect();
      let broken: Error | undefined;
      try {
        await client.query("BEGIN");
        const result = await work(client as unknown as Queryable);
        await client.query("COMMIT");
        return result;
      } catch (e) {
        await client.query("ROLLBACK").catch((err: Error) => {
          broken = err;
        });
        const retryable = isPgError(e, PG.serialization) || isPgError(e, PG.deadlock);
        if (!retryable || attempt >= 4) throw e;
      } finally {
        client.release(broken);
      }
    }
  }

  close() {
    return this.#pool.end();
  }
}
