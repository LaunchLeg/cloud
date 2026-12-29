import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { type Db, MIGRATIONS } from "./index.ts";
import * as schema from "./schema.ts";

/** A Postgres inside this process, for tests and development: in `dir`, or in memory. */
export const openLocalDb = async (dir?: string) => {
	const client = new PGlite(dir);
	const db = drizzle(client, { schema });
	await migrate(db, { migrationsFolder: fileURLToPath(MIGRATIONS) });
	return { db: db as unknown as Db, close: () => client.close() };
};
