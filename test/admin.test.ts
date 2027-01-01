import { afterAll, beforeAll, expect, test } from "vitest";
import { findUser } from "../server/services/users.ts";
import { keysOf, MB, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let boss: Awaited<ReturnType<typeof server.owner>>;
beforeAll(async () => {
	server = await startServer();
	boss = await server.owner();
});
afterAll(() => server.close());

const idOf = async (name: string) =>
	(await findUser(server.db, name))?.id as string;
const player = async (name: string) => {
	const page = await server.signUp(name);
	return { page, launcher: await server.connect(page), id: await idOf(name) };
};
const get = async <T>(path: string) =>
	(await (await boss("GET", `/admin${path}`)).json()) as T;
type Backups = { id: string; appId: string; locked: boolean }[];
const NONE = {
	quotaMb: null,
	maxBackupMb: null,
	keep: null,
	totalMb: null,
	accounts: null,
};

test("a member gets at nothing of the owner's side", async () => {
	const { page, launcher, id } = await player("member");
	const backup = await server.upload(launcher, Buffer.from("mine"));
	const answers = await Promise.all([
		page("GET", "/admin/overview"),
		page("GET", "/admin/settings"),
		page("PUT", "/admin/settings", NONE),
		page("GET", `/admin/users/${id}`),
		page("PATCH", `/admin/users/${id}`, { quotaMb: 1000 }),
		page("DELETE", `/admin/users/${id}/devices`),
		page("GET", `/admin/users/${id}/backups`),
		page("DELETE", `/admin/users/${id}/backups?app=alpha`),
		page("GET", `/admin/users/${id}/backups/${backup}/content`),
	]);
	expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 403));
	expect((await server.browser()("GET", "/admin/overview")).status).toBe(401);
});

test("the owner sees what each person has", async () => {
	const { launcher, id } = await player("seen");
	await player("idle");
	await server.upload(launcher, Buffer.from("12345"));
	const { people, disk } = await get<{
		people: { username: string; usedBytes: number; launchers: number }[];
		disk: { freeBytes: number; totalBytes: number };
	}>("/overview");
	const of = (name: string) => people.find((one) => one.username === name);
	expect(of("seen")).toMatchObject({ usedBytes: 5, launchers: 1 });
	expect(of("boss")).toMatchObject({
		usedBytes: 0,
		launchers: 0,
		lastSeenAt: null,
	});
	expect(disk.totalBytes).toBeGreaterThan(disk.freeBytes);
	expect(await get(`/users/${id}`)).toMatchObject({
		username: "seen",
		usedBytes: 5,
		password: false,
		identities: [],
		devices: [{ name: "PC" }],
	});
	expect(
		(await boss("GET", `/admin/users/${crypto.randomUUID()}`)).status,
	).toBe(404);
});

test("the owner manages someone's saves, and only theirs by that address", async () => {
	const one = await player("one");
	const two = await player("two");
	const add = (n: number, change = {}) =>
		server.upload(one.launcher, Buffer.from(`one ${n}`), change);
	const first = await add(1);
	const second = await add(2);
	const other = await add(3, { appId: "beta" });
	const theirs = `/admin/users/${one.id}/backups`;

	const file = await boss("GET", `${theirs}/${first}/content`);
	expect(await file.text()).toBe("one 1");
	const wrong = `/admin/users/${two.id}/backups/${first}`;
	expect((await boss("GET", `${wrong}/content`)).status).toBe(404);
	expect((await boss("DELETE", wrong)).status).toBe(404);

	await boss("PATCH", `${theirs}/${second}`, { locked: true });
	const list = await get<Backups>(`/users/${one.id}/backups`);
	expect(list.find(({ id }) => id === second)?.locked).toBe(true);
	expect((await boss("DELETE", `${theirs}/${first}`)).status).toBe(204);
	expect((await boss("DELETE", theirs)).status).toBe(400);
	expect((await boss("DELETE", `${theirs}?app=alpha`)).status).toBe(204);
	const left = await get<Backups>(`/users/${one.id}/backups`);
	expect(left.map(({ id }) => id)).toEqual([other]);
	expect(
		(await keysOf(server.storage)).filter((key) => key.includes(one.id)),
	).toHaveLength(1);
});

test("someone deletes all of a game's saves, their own alone", async () => {
	const mine = await player("mine");
	const yours = await player("yours");
	await server.upload(mine.launcher, Buffer.from("a"));
	await server.upload(yours.launcher, Buffer.from("b"));
	expect((await mine.page("DELETE", "/backups?app=alpha")).status).toBe(204);
	expect(await get(`/users/${mine.id}/backups`)).toEqual([]);
	expect(await get(`/users/${yours.id}/backups`)).toHaveLength(1);
});

test("the owner disconnects someone's launchers, one or all", async () => {
	const { page, launcher, id } = await player("lost");
	const second = await server.connect(page, { name: "Laptop" });
	const { devices } = await get<{ devices: { id: string; name: string }[] }>(
		`/users/${id}`,
	);
	const pc = devices.find(({ name }) => name === "PC");
	await boss("DELETE", `/admin/users/${id}/devices/${pc?.id}`);
	expect((await launcher("GET", "/me")).status).toBe(401);
	expect((await second("GET", "/me")).status).toBe(200);
	await boss("DELETE", `/admin/users/${id}/devices`);
	expect((await second("GET", "/me")).status).toBe(401);
	expect((await page("GET", "/me")).status).toBe(401);

	await boss("DELETE", `/admin/users/${await idOf("boss")}/devices`);
	expect((await boss("GET", "/me")).status).toBe(200);
});

test("limits set in the panel count at once, and clear to the defaults", async () => {
	const { launcher, page, id } = await player("limited");
	const quota = async () =>
		(
			(await (await page("GET", "/me")).json()) as {
				storage: { quotaBytes: number };
			}
		).storage.quotaBytes;
	const announce = async (size: number) =>
		(await server.announce(launcher, Buffer.alloc(size, size % 251))).status;

	const set = (change: object) =>
		boss("PUT", "/admin/settings", { ...NONE, ...change });
	expect((await set({ quotaMb: 2, maxBackupMb: 1, keep: 1 })).status).toBe(204);
	expect(await quota()).toBe(2 * MB);
	expect(await announce(MB + 1)).toBe(413);
	await server.upload(launcher, Buffer.from("old"), { madeAt: 1 });
	await server.upload(launcher, Buffer.from("new"), { madeAt: 2 });
	expect(await get(`/users/${id}/backups`)).toHaveLength(1);

	await boss("PATCH", `/admin/users/${id}`, { quotaMb: 7 });
	expect(await quota()).toBe(7 * MB);
	await boss("PATCH", `/admin/users/${id}`, { quotaMb: null });
	expect(await quota()).toBe(2 * MB);
	await set({});
	expect(await quota()).toBe(10 * MB);
	expect(await announce(MB + 1)).toBe(200);

	for (const wrong of [{ quotaMb: 0 }, { maxBackupMb: 5001 }, { keep: 1.5 }])
		expect((await set(wrong)).status).toBe(400);
	const own = `/admin/users/${await idOf("boss")}`;
	expect((await boss("PATCH", own, { quotaMb: 3 })).status).toBe(204);
	expect(
		(await boss("PATCH", own, { quotaMb: 3, status: "suspended" })).status,
	).toBe(404);
});

test("everyone's saves together stay under the server's limit, also at once", async () => {
	// With those whose file never came: they hold their room too
	const used = (await get<{ usedBytes: number }[]>("/users")).reduce(
		(sum, { usedBytes }) => sum + usedBytes,
		0,
	);
	const launchers = await Promise.all(
		["full-a", "full-b", "full-c"].map(async (name) => player(name)),
	);
	const room = Math.ceil(used / MB) + 1;
	await boss("PUT", "/admin/settings", { ...NONE, totalMb: room });
	const size = Math.floor((room * MB - used) / 2);
	const answers = await Promise.all(
		launchers.map(({ launcher }, index) =>
			server.announce(launcher, Buffer.alloc(size, index)),
		),
	);
	const refused = answers.filter(({ status }) => status !== 200);
	expect(refused.map(({ status }) => status)).toEqual([507]);
	expect(await refused[0]?.json()).toEqual({ error: "server_full" });
	expect(await get("/overview")).toMatchObject({
		limits: { total: room * MB, accounts: null },
	});
	await boss("PUT", "/admin/settings", NONE);
});
