import { afterAll, beforeAll, expect, test } from "vitest";
import { changesTo, libraryOf } from "../shared/library.ts";
import { startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let count = 0;
beforeAll(async () => {
	server = await startServer();
});
afterAll(() => server.close());

const game = (key: string, id: string) => ({ key, ids: [id] });
const play = (seconds: number) => ({
	playtime: { "1.0": { seconds, launches: 2, lastAt: "2026-12-20T10:00:00Z" } },
});
const BEFORE = {
	format: "launcher-data",
	version: 1,
	added: "later",
	settings: { language: "pl", uploadLimit: 2 },
	registries: [{ name: "Friends", url: "https://example.com/r.json" }],
	shelf: {
		favourites: [game("hollow knight", "hk")],
		collections: [
			{
				id: "c1",
				name: "Co-op",
				games: [game("factorio", "fac"), game("id:alpha", "alpha")],
			},
		],
	},
	games: { hk: { ...play(3600), note: "Go left" } },
};
const AFTER = {
	...BEFORE,
	settings: { language: "en" },
	registries: [],
	shelf: { favourites: [game("factorio", "fac")], collections: [] },
	games: { hk: play(7200), fac: play(60) },
};

/** Someone whose launcher synced each of these, one after another. */
const player = async (...versions: unknown[]) => {
	const page = await server.signUp(`player-${++count}`);
	const launcher = await server.connect(page);
	const put = async (revision: number, data: unknown) =>
		(
			await launcher("PUT", "/data", {
				headers: { "If-Match": `"${revision}"` },
				body: JSON.stringify(data),
			})
		).status;
	for (const [i, data] of versions.entries())
		expect(await put(i, data)).toBe(200);
	return { page, launcher, put };
};
const json = async (response: Response | Promise<Response>) =>
	(await response).json();

test("shows what is synced, with names people know", async () => {
	const { page, launcher } = await player(BEFORE);
	await server.upload(launcher, Buffer.from("x"), {
		appId: "alpha",
		appName: "Alpha: The Game",
	});
	expect(await json(page("GET", "/library"))).toMatchObject({
		library: {
			played: [{ name: "Hollow Knight", seconds: 3600, launches: 2 }],
			favourites: ["Hollow Knight"],
			collections: [{ name: "Co-op", games: ["Factorio", "Alpha: The Game"] }],
			registries: [{ name: "Friends" }],
			settings: [
				{ name: "Language", value: "Polish" },
				{ name: "Upload limit", value: "2 MB/s" },
			],
		},
		versions: [{ revision: 1, device: "PC", restoredFrom: null }],
	});
});

test("names a game by what its launcher sent, else by its id", () => {
	const named = (id: string, game = {}) =>
		libraryOf({ games: { [id]: { ...play(60), ...game } } }, new Map())
			.played[0]?.name;
	expect(named("shop.hk", { name: "Hollow Knight" })).toBe("Hollow Knight");
	expect(named("shop.hk", { name: "Hollow Knight", customName: "Mine" })).toBe(
		"Mine",
	);
	expect(named("shop.whos-your-daddy")).toBe("Whos Your Daddy");
	expect(named("stardew-valley")).toBe("Stardew Valley");
	expect(named("own.0219f64b-a4f3-4e14-b988-1114207d700b")).toBe(
		"A game added by hand",
	);
});

test("a name the launcher sent is no change to go back to", () => {
	const games = (game: object) => ({ games: { hk: { ...play(60), ...game } } });
	expect(
		changesTo(games({}), games({ name: "Hollow Knight" }), new Map()),
	).toEqual([]);
});

test("nothing synced, or nothing readable, is no error", async () => {
	const { page } = await player();
	expect(await json(page("GET", "/library"))).toEqual({
		library: null,
		versions: [],
	});
	const strange = {
		settings: 5,
		registries: [null, { url: 1 }],
		shelf: { favourites: "no", collections: [{ id: "a" }] },
		games: { a: null, b: { playtime: { x: { seconds: -1 } } } },
	};
	expect(libraryOf(strange, new Map())).toEqual({
		played: [],
		favourites: [],
		collections: [],
		registries: [],
		settings: [],
	});
});

test("says what going back changes, then does it without losing play time", async () => {
	const { page, launcher, put } = await player(BEFORE, AFTER);
	expect(await json(page("GET", "/library/1/changes"))).toEqual([
		{ about: "Collection Co-op", change: "comes back with 2 games" },
		{ about: "Favourites", change: "gets back Hollow Knight" },
		{ about: "Favourites", change: "loses Factorio" },
		{
			about: "Registry Friends",
			change: "comes back, once you add it in a launcher",
		},
		{ about: "Language", change: "goes from English back to Polish" },
		{ about: "Upload limit", change: "goes from the default back to 2 MB/s" },
		{ about: "Hollow Knight", change: "goes back to its note" },
	]);
	expect((await page("POST", "/library/1/restore", { newest: 2 })).status).toBe(
		204,
	);
	expect(await json(launcher("GET", "/data"))).toEqual({
		revision: 3,
		data: {
			...BEFORE,
			games: { hk: { ...play(7200), note: "Go left" }, fac: play(60) },
		},
	});
	const { versions } = (await json(page("GET", "/library"))) as {
		versions: { restoredFrom: string | null; device: string | null }[];
	};
	expect(versions[0]).toMatchObject({
		device: null,
		restoredFrom: expect.any(String),
	});
	expect(await json(page("GET", "/library/1/changes"))).toEqual([]);
	// A launcher that hasn't seen it can't save over it
	expect(await put(2, AFTER)).toBe(412);
});

test("goes back only over what they saw, and only in their own", async () => {
	const { page } = await player(BEFORE, AFTER);
	const restore = (who: typeof page, revision: unknown, newest: number) =>
		who("POST", `/library/${revision}/restore`, { newest });
	expect((await restore(page, 1, 1)).status).toBe(412);
	expect((await restore(page, 9, 2)).status).toBe(404);
	expect((await restore(page, "1e3", 2)).status).toBe(400);
	const { page: other } = await player();
	expect((await restore(other, 1, 2)).status).toBe(404);
	expect((await other("GET", "/library/1/changes")).status).toBe(404);
	expect((await server.browser()("GET", "/library")).status).toBe(401);
});
