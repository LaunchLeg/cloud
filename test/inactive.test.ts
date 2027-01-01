import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readConfig } from "../server/config.ts";
import { users } from "../server/db/schema.ts";
import { deleteInactive, deleteMember } from "../server/services/users.ts";
import { keysOf, ORIGIN, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
	server = await startServer();
});
afterAll(() => server.close());

const away = (username: string, months: number) => {
	const lastSeenAt = new Date();
	lastSeenAt.setMonth(lastSeenAt.getMonth() - months);
	return server.db
		.update(users)
		.set({ lastSeenAt })
		.where(eq(users.username, username));
};
const names = async () =>
	(await server.db.select().from(users)).map(({ username }) => username).sort();

test("only accounts nobody used for long enough are deleted", async () => {
	const { db, storage } = server;
	await server.owner();
	const gone = await server.signUp("gone");
	await server.upload(await server.connect(gone), Buffer.from("save"));
	const launcher = await server.connect(await server.signUp("plays"));
	const reader = await server.signUp("reads");
	await server.signUp("recent");
	await server.signUp("banned");
	await db
		.update(users)
		.set({ status: "suspended" })
		.where(eq(users.username, "banned"));
	for (const name of ["boss", "gone", "plays", "reads", "banned"])
		await away(name, 13);
	await away("recent", 11);

	// Both come back just in time
	expect((await launcher("GET", "/me")).status).toBe(200);
	expect((await reader("GET", "/me")).status).toBe(200);

	expect(await deleteInactive(db, storage, 12)).toBe(1);
	expect(await names()).toEqual(["banned", "boss", "plays", "reads", "recent"]);
	expect(await keysOf(storage)).toEqual([]);
	expect(await deleteInactive(db, storage, 12)).toBe(0);
});

test("someone who came back meanwhile stays, with their saves", async () => {
	const { db, storage } = server;
	const back = await server.signUp("back");
	await server.upload(await server.connect(back), Buffer.from("other"));
	const [user] = await db
		.select()
		.from(users)
		.where(eq(users.username, "back"));
	await expect(
		deleteMember(
			db,
			storage,
			user?.id as string,
			eq(users.status, "suspended"),
		),
	).rejects.toThrow("not_found");
	expect(await names()).toContain("back");
	expect(await keysOf(storage)).toHaveLength(1);
});

test("it is off by default, and not too short", () => {
	expect(readConfig({ PUBLIC_URL: ORIGIN }).INACTIVE_MONTHS).toBe(null);
	expect(
		readConfig({ PUBLIC_URL: ORIGIN, INACTIVE_MONTHS: "12" }).INACTIVE_MONTHS,
	).toBe(12);
	expect(() =>
		readConfig({ PUBLIC_URL: ORIGIN, INACTIVE_MONTHS: "1" }),
	).toThrow("INACTIVE_MONTHS");
});
