import { eq } from "drizzle-orm";
import { readConfig } from "./config.ts";
import { loginUrl } from "./context.ts";
import { type Db, openDb } from "./db/index.ts";
import { backups } from "./db/schema.ts";
import { fileKey } from "./services/backups.ts";
import { createLoginLink, findUser } from "./services/users.ts";
import { copyFiles, openStorage } from "./storage/index.ts";

const USAGE = `yarn cli login-link <username>    a link that signs someone in, once, within a day
yarn cli storage-copy <local|s3>  copies all backups to the other storage; stop the server first`;

const loginLink = async (db: Db, origin: string, username: string) => {
	const user = await findUser(db, username);
	if (!user) throw new Error(`There is no user "${username}".`);
	console.log(loginUrl(origin, await createLoginLink(db, user.id)));
};

const storageCopy = async (db: Db, dataDir: string, to: "local" | "s3") => {
	const from = to === "s3" ? "local" : "s3";
	const rows = await db
		.select()
		.from(backups)
		.where(eq(backups.state, "ready"));
	await copyFiles(
		await openStorage(from, dataDir),
		await openStorage(to, dataDir),
		rows.map((row) => ({ ...row, key: fileKey(row) })),
	);
	console.log(
		`Copied ${rows.length} backups. Set STORAGE=${to} and start the server; the old files are still there.`,
	);
};

const [command, argument] = process.argv.slice(2);
try {
	const config = readConfig();
	const known =
		(command === "login-link" && argument) ||
		(command === "storage-copy" && (argument === "local" || argument === "s3"));
	if (!known) throw new Error(USAGE);
	const { db, close } = await openDb(config.DATABASE_URL);
	try {
		if (command === "login-link")
			await loginLink(db, config.PUBLIC_URL.origin, argument as string);
		else await storageCopy(db, config.DATA_DIR, argument as "local" | "s3");
	} finally {
		await close();
	}
} catch (err) {
	console.error((err as Error).message);
	process.exitCode = 1;
}
