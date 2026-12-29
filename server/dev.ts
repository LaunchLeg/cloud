/*
 * The server for development: its database runs in this process and is kept in
 * data/dev, with the files. `yarn dev:web` serves the panel beside it.
 */
import { mkdirSync } from "node:fs";
import { readConfig } from "./config.ts";
import { contextOf } from "./context.ts";
import { openLocalDb } from "./db/memory.ts";
import { run } from "./serve.ts";
import { openStorage } from "./storage/index.ts";

const config = readConfig({
	PUBLIC_URL: "http://localhost:5174",
	DATA_DIR: "./data/dev",
	// Steam listens on 8080 of this computer
	PORT: "8790",
	PASSWORDS: "true",
	...process.env,
});
mkdirSync(config.DATA_DIR, { recursive: true });
const { db, close } = await openLocalDb(`${config.DATA_DIR}/db`);
const storage = await openStorage(config.STORAGE, config.DATA_DIR);
await run(contextOf(config, db, storage), { port: config.PORT, close });
