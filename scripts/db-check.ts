/* Fails when server/db/schema.ts changed without a migration for it. */
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, rmSync } from "node:fs";

const FROM = "server/db/migrations";
// In the project: drizzle-kit takes only a relative folder
const COPY = "node_modules/.db-check";
const count = (dir: string) =>
	readdirSync(dir).filter((file) => file.endsWith(".sql")).length;

rmSync(COPY, { recursive: true, force: true });
cpSync(FROM, COPY, { recursive: true });
execFileSync(
	process.execPath,
	["node_modules/drizzle-kit/bin.cjs", "generate"],
	{
		env: { ...process.env, MIGRATIONS_OUT: `./${COPY}` },
		stdio: ["ignore", "ignore", "inherit"],
	},
);
const drifted = count(COPY) !== count(FROM);
rmSync(COPY, { recursive: true, force: true });
if (drifted) {
	console.error("The schema changed without a migration: yarn db:generate");
	process.exit(1);
}
