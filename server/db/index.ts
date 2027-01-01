import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema.ts";

/** Postgres, or PGlite in tests and development. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS = new URL("./migrations", import.meta.url);

// Any number, the same for every instance of the server
const MIGRATION_LOCK = 7_265_001;

const LOCKS = { space: 7_265_002, accounts: 7_265_003 };

/**
 * Until the transaction ends, others that ask for the same wait. For limits that
 * count everyone: two at once would each see room for one more.
 */
export const oneAtATime = async (tx: Db, what: keyof typeof LOCKS) => {
	await tx.execute(sql`select pg_advisory_xact_lock(${LOCKS[what]}::bigint)`);
};

/** Connects and brings the tables up to date, one instance at a time. */
export const openDb = async (url: string | undefined) => {
	// Without an address, pg reads PGHOST, PGUSER, PGPASSWORD and so on
	const pool = new pg.Pool(url ? { connectionString: url } : {});
	// A lost idle connection is replaced; without this it would end the process
	pool.on("error", (err) => console.error("Database:", err.message));
	const db = drizzle(pool, { schema });
	const lock = await pool.connect();
	try {
		await lock.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
		await migrate(db, { migrationsFolder: fileURLToPath(MIGRATIONS) });
	} finally {
		await lock
			.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK])
			.catch(() => {});
		lock.release();
	}
	return { db: db as Db, close: () => pool.end() };
};
