import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readConfig } from "./config.ts";
import { contextOf } from "./context.ts";
import { openDb } from "./db/index.ts";
import { run } from "./serve.ts";
import { checkStorage, openStorage } from "./storage/index.ts";

const fail =
	(what: string) =>
	(err: unknown): never => {
		const { message, cause } = err as Error;
		const reason = cause instanceof Error ? cause.message : message;
		console.error(`${what}${reason || err}`);
		process.exit(1);
	};

const config = await Promise.resolve()
	.then(() => readConfig())
	.catch(fail(""));
const storage = await openStorage(config.STORAGE, config.DATA_DIR)
	.then(async (opened) => {
		await checkStorage(opened);
		return opened;
	})
	.catch(fail(`The storage (${config.STORAGE}) can't be used: `));
const { db, close } = await openDb(config.DATABASE_URL).catch(
	fail("The database can't be used: "),
);

const web = fileURLToPath(new URL("../dist", import.meta.url));
await run(contextOf(config, db, storage), {
	port: config.PORT,
	web: existsSync(web) ? web : undefined,
	close,
});
