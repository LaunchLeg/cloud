import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { backups, documents, users } from "../server/db/schema.ts";
import { cleanBackups } from "../server/services/backups.ts";
import { DAY } from "../server/services/tokens.ts";
import { findUser } from "../server/services/users.ts";
import { keysOf, MB, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let count = 0;
beforeAll(async () => {
	server = await startServer();
});
afterAll(() => server.close());

/** Someone new, with a launcher. */
const player = async () => {
	const page = await server.signUp(`player-${++count}`);
	return { page, launcher: await server.connect(page) };
};
type Launcher = Awaited<ReturnType<typeof player>>["launcher"];
const put = (launcher: Launcher, revision: number, note: string) =>
	launcher("PUT", "/data", {
		headers: { "If-Match": `"${revision}"` },
		body: JSON.stringify({ format: "launcher-data", version: 1, note }),
	});
const listed = async (launcher: Launcher, app = "") =>
	(await (await launcher("GET", `/backups${app}`)).json()) as {
		id: string;
		madeAt: number;
	}[];

test("data is saved over the revision it was made from", async () => {
	const { launcher } = await player();
	expect(await (await launcher("GET", "/data")).json()).toEqual({
		revision: 0,
		data: null,
	});
	expect((await put(launcher, 0, "one\u0000")).status).toBe(200);
	expect((await put(launcher, 0, "lost")).status).toBe(412);
	expect((await put(launcher, 1, "two")).status).toBe(200);
	expect(await (await launcher("GET", "/data")).json()).toMatchObject({
		revision: 2,
		data: { note: "two" },
	});
	expect(
		(
			await launcher("PUT", "/data", {
				body: '{"format":"launcher-data","version":1}',
			})
		).status,
	).toBe(428);
	const strange = await launcher("PUT", "/data", {
		headers: { "If-Match": '"2"' },
		body: "{}",
	});
	expect(strange.status).toBe(400);
});

test("of two at once, one gets in", async () => {
	const { launcher } = await player();
	const statuses = await Promise.all(
		["a", "b", "c", "d"].map(async (n) => (await put(launcher, 0, n)).status),
	);
	expect(statuses.sort()).toEqual([200, 412, 412, 412]);
});

test("keeps the last revisions", async () => {
	const { launcher } = await player();
	for (let i = 0; i < 12; i++) await put(launcher, i, String(i));
	const rows = await server.db
		.select()
		.from(documents)
		.innerJoin(users, eq(users.id, documents.userId))
		.where(eq(users.username, `player-${count}`));
	expect(rows).toHaveLength(10);
	expect(await (await launcher("GET", "/data")).json()).toMatchObject({
		revision: 12,
	});
});

test("the last version of each day stays for two weeks", async () => {
	const { launcher } = await player();
	const own = eq(
		documents.userId,
		(await findUser(server.db, `player-${count}`))?.id as string,
	);
	// Two a day on days 20 to 1, before 10 of today
	for (let i = 0; i < 40; i++) {
		await put(launcher, i, String(i));
		await server.db
			.update(documents)
			.set({ createdAt: new Date(Date.now() - (20 - (i >> 1)) * DAY) })
			.where(and(own, eq(documents.revision, i + 1)));
	}
	for (let i = 40; i < 50; i++) await put(launcher, i, String(i));
	const rows = await server.db
		.select({ revision: documents.revision })
		.from(documents)
		.where(own)
		.orderBy(documents.revision);
	expect(rows.map(({ revision }) => revision)).toEqual([
		...Array.from({ length: 13 }, (_, i) => 16 + 2 * i),
		...Array.from({ length: 10 }, (_, i) => 41 + i),
	]);
});

test("a backup is there once its whole file came", async () => {
	const { launcher, page } = await player();
	const content = Buffer.from("the saves");
	const announced = await server.announce(launcher, content);
	const { id, state } = (await announced.json()) as Record<string, string>;
	expect(state).toBe("pending");
	expect(await listed(launcher)).toEqual([]);

	const wrong = await server.send(
		launcher,
		id as string,
		Buffer.from("the savez"),
	);
	expect(await wrong.json()).toEqual({ error: "wrong_file" });
	const short = await server.send(launcher, id as string, Buffer.from("the"));
	expect(short.status).toBe(400);
	const long = await server.send(launcher, id as string, Buffer.alloc(99));
	expect(long.status).toBe(400);
	expect(await listed(launcher)).toEqual([]);

	expect((await server.send(launcher, id as string, content)).status).toBe(204);
	expect(await listed(launcher, "?app=alpha")).toMatchObject([
		{ id, registryUrl: "https://games.test/registry.json" },
	]);
	expect(await listed(launcher, "?app=beta")).toEqual([]);
	for (const from of [
		await launcher("GET", `/backups/${id}/content`),
		await page("GET", `/backups/${id}/content`),
	]) {
		expect(from.headers.get("Content-Disposition")).toMatch(/^attachment/);
		expect(Buffer.from(await from.arrayBuffer())).toEqual(content);
	}
	expect(await (await server.announce(launcher, content)).json()).toEqual({
		id,
		state: "ready",
	});
});

test("nobody gets at another's backups", async () => {
	const { launcher } = await player();
	const id = await server.upload(launcher, Buffer.from("private"));
	const other = await player();
	expect(await listed(other.launcher)).toEqual([]);
	const statuses = [
		await other.launcher("GET", `/backups/${id}/content`),
		await server.send(other.launcher, id, Buffer.from("private")),
		await other.page("GET", `/backups/${id}/content`),
		await other.page("PATCH", `/backups/${id}`, { locked: true }),
		await other.page("DELETE", `/backups/${id}`),
	].map(({ status }) => status);
	expect(statuses).toEqual([404, 404, 404, 404, 404]);
	expect(await listed(launcher)).toHaveLength(1);
});

test("keeps the newest backups and the locked ones", async () => {
	const { launcher, page } = await player();
	const add = (n: number, change = {}) =>
		server.upload(launcher, Buffer.from(`saves ${n}`), {
			madeAt: n,
			...change,
		});
	const first = await add(1);
	await page("PATCH", `/backups/${first}`, { locked: true });
	await add(9, { instanceId: "other" });
	for (const n of [2, 3, 4, 5]) await add(n);
	expect((await listed(launcher)).map(({ madeAt }) => madeAt)).toEqual([
		9, 5, 4, 3, 1,
	]);
});

test("one deleted in the panel doesn't come back", async () => {
	const { launcher, page } = await player();
	const content = Buffer.from("unwanted");
	const id = await server.upload(launcher, content);
	expect((await page("DELETE", `/backups/${id}`)).status).toBe(204);
	expect(await listed(launcher)).toEqual([]);
	expect((await keysOf(server.storage)).some((key) => key.includes(id))).toBe(
		false,
	);
	expect(await (await server.announce(launcher, content)).json()).toEqual({
		id,
		state: "deleted",
	});
	expect((await server.send(launcher, id, content)).status).toBe(404);
});

test("there is room for the quota, also for many at once", async () => {
	const { launcher } = await player();
	const big = await server.announce(launcher, Buffer.alloc(5 * MB + 1));
	expect([big.status, await big.json()]).toEqual([
		413,
		{ error: "backup_too_large" },
	]);
	const statuses = await Promise.all(
		[1, 2, 3, 4, 5].map(
			async (n) =>
				(await server.announce(launcher, Buffer.alloc(3 * MB, n))).status,
		),
	);
	expect(statuses.sort()).toEqual([200, 200, 200, 507, 507]);
});

test("a backup's names can't lead elsewhere", async () => {
	const { launcher } = await player();
	for (const change of [
		{ file: "../evil.zip" },
		{ file: 'a".zip' },
		{ file: "con.exe" },
		{ appId: "a\u0000b" },
		{ sha256: "x" },
		{ registryUrl: "javascript:alert(1)" },
	])
		expect(
			(await server.announce(launcher, Buffer.from("x"), change)).status,
			JSON.stringify(change),
		).toBe(400);
});

test("cleans up what never finished and files nobody has", async () => {
	const { launcher } = await player();
	const kept = await server.upload(launcher, Buffer.from("kept"));
	const pending = (await (
		await server.announce(launcher, Buffer.from("pending"))
	).json()) as { id: string };
	const gone = await server.upload(launcher, Buffer.from("gone"));
	await server.db.delete(backups).where(eq(backups.id, gone));
	await cleanBackups(server.db, server.storage);
	expect((await keysOf(server.storage)).some((key) => key.includes(gone))).toBe(
		true,
	);

	await cleanBackups(server.db, server.storage, Date.now() + 2 * DAY);
	const keys = await keysOf(server.storage);
	expect(keys.some((key) => key.includes(gone))).toBe(false);
	expect(keys.some((key) => key.includes(kept))).toBe(true);
	expect((await listed(launcher)).map(({ id }) => id)).toEqual([kept]);
	const rows = await server.db
		.select()
		.from(backups)
		.where(eq(backups.id, pending.id));
	expect(rows).toEqual([]);
});
