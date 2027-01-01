import { z } from "zod";

/*
 * What the panel shows of the launcher's data. The launcher owns the format
 * (its src/schema/launcherData.ts) and may add to it: what can't be read here
 * is left out, never an error.
 */

const text = z.string().catch("");
const count = z.number().nonnegative().catch(0);
/** A list or a record without the entries that can't be read. */
const listOf = <T extends z.ZodType>(item: T) =>
	z
		.array(z.unknown())
		.catch([])
		.transform((list) =>
			list.flatMap((one) => {
				const read = item.safeParse(one);
				return read.success ? [read.data] : [];
			}),
		);
const recordOf = <T extends z.ZodType>(value: T) =>
	z
		.record(z.string(), z.unknown())
		.catch({})
		.transform((entries) =>
			Object.fromEntries(
				Object.entries(entries).flatMap(([key, one]) => {
					const read = value.safeParse(one);
					return read.success ? [[key, read.data] as const] : [];
				}),
			),
		);

const shelfGameSchema = z.object({
	key: z.string(),
	ids: listOf(z.string()),
});
type ShelfGame = z.infer<typeof shelfGameSchema>;

const collectionSchema = z.object({
	id: z.string(),
	name: z.string(),
	games: listOf(shelfGameSchema),
});

const gameSchema = z.looseObject({
	// Launchers up to 1.2.0 send none
	name: text,
	playtime: recordOf(
		z.object({
			seconds: count,
			launches: count,
			lastAt: z.string().optional().catch(undefined),
		}),
	),
	customName: text,
	note: text,
	modProfiles: listOf(z.looseObject({ id: z.string(), name: text })),
});

const dataSchema = z.object({
	settings: recordOf(z.union([z.string(), z.number(), z.boolean()])),
	registries: listOf(z.object({ name: text, url: z.string() })),
	shelf: z
		.object({
			favourites: listOf(shelfGameSchema),
			collections: listOf(collectionSchema),
		})
		.catch({ favourites: [], collections: [] }),
	games: recordOf(gameSchema),
});
type Data = z.infer<typeof dataSchema>;

const EMPTY = { settings: {}, registries: [], games: {} };
const parse = (data: unknown): Data =>
	dataSchema.parse(data && typeof data === "object" ? data : EMPTY);

/* Names */

/** Names of games by their id, as the backups of their saves have them. */
export type Names = ReadonlyMap<string, string>;

const capitalized = (words: string) =>
	words.replace(/(^|[\s-])\p{L}/gu, (start) => start.toUpperCase());

/** Collections keep a game by its simplified name, or by its id alone. */
const nameOfKey = (key: string) =>
	key.startsWith("id:") ? "" : capitalized(key.split("\u0000")[0] ?? "");

/**
 * An id nothing names is mostly the name with hyphens, after its registry's:
 * "example.stardew-valley". One of a game the player added is random.
 */
const nameOfId = (id: string) =>
	id.startsWith("own.")
		? "A game added by hand"
		: capitalized(id.replace(/^[^.]+\.(?=.)/, "").replaceAll(/[-_]+/g, " "));

const namer = (data: Data[], names: Names) => {
	const known = new Map<string, string>();
	const shelves = data.flatMap(({ shelf }) => [
		...shelf.favourites,
		...shelf.collections.flatMap(({ games }) => games),
	]);
	for (const { key, ids } of shelves)
		for (const id of ids) if (nameOfKey(key)) known.set(id, nameOfKey(key));
	for (const [id, name] of names) known.set(id, name);
	for (const { games } of data)
		for (const [id, { name }] of Object.entries(games))
			if (name) known.set(id, name);
	for (const { games } of data)
		for (const [id, { customName }] of Object.entries(games))
			if (customName) known.set(id, customName);
	const ofId = (id: string) => known.get(id) ?? nameOfId(id);
	return {
		ofId,
		ofGame: ({ key, ids }: ShelfGame) => {
			const id = ids.find((one) => known.has(one)) ?? ids[0];
			return id ? ofId(id) : nameOfKey(key) || key.replace(/^id:/, "");
		},
	};
};

const SETTINGS: Record<string, string> = {
	language: "Language",
	runInBackground: "Keep running in the background",
	notifications: "Notifications",
	discordActivity: "Discord activity",
	gameStart: "When a game starts",
	librarySort: "Library order",
	browseSort: "Browse order",
	checkUpdates: "Check for launcher updates",
	gameUpdates: "Game updates",
	interfaceSize: "Interface size",
	controllerNavigation: "Controller navigation",
	registryRefresh: "Refresh registries",
	steamSpeed: "Steam download speed",
	downloadHours: "Download only at set hours",
	downloadFrom: "Downloads from",
	downloadTo: "Downloads until",
	keepAwake: "Stay awake while downloading",
	whilePlaying: "Downloads while playing",
	whilePlayingLimit: "Limit while playing",
	steamDownloadLimit: "Steam download limit",
	torrentDownloadLimit: "Torrent download limit",
	httpDownloadLimit: "Other downloads limit",
	uploadLimit: "Upload limit",
};
const UNITS: Record<string, string> = {
	interfaceSize: "%",
	registryRefresh: " min",
	whilePlayingLimit: " MB/s",
	steamDownloadLimit: " MB/s",
	torrentDownloadLimit: " MB/s",
	httpDownloadLimit: " MB/s",
	uploadLimit: " MB/s",
};
const LANGUAGES: Record<string, string> = {
	sys: "As the system",
	en: "English",
	it: "Italian",
	pl: "Polish",
	ru: "Russian",
};

const settingName = (key: string) => SETTINGS[key] ?? key;
const settingValue = (
	key: string,
	value: string | number | boolean | undefined,
) => {
	if (value === undefined) return "the default";
	if (typeof value === "boolean") return value ? "On" : "Off";
	if (key === "language") return LANGUAGES[value] ?? String(value);
	return `${value}${UNITS[key] ?? ""}`;
};

/* What there is */

/** The launcher's data, ready to show. */
export const libraryOf = (raw: unknown, names: Names) => {
	const data = parse(raw);
	const { ofId, ofGame } = namer([data], names);
	const games = Object.entries(data.games).map(([id, game]) => {
		const records = Object.values(game.playtime);
		return {
			id,
			name: ofId(id),
			seconds: records.reduce((sum, { seconds }) => sum + seconds, 0),
			launches: records.reduce((sum, { launches }) => sum + launches, 0),
			lastAt:
				records
					.flatMap(({ lastAt }) =>
						lastAt && !Number.isNaN(Date.parse(lastAt)) ? [lastAt] : [],
					)
					.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
		};
	});
	return {
		played: games
			.filter(({ seconds, launches }) => seconds || launches)
			.sort((a, b) => b.seconds - a.seconds),
		favourites: data.shelf.favourites.map(ofGame),
		collections: data.shelf.collections.map(({ id, name, games }) => ({
			id,
			name,
			games: games.map(ofGame),
		})),
		registries: data.registries,
		settings: Object.entries(data.settings).map(([key, value]) => ({
			key,
			name: settingName(key),
			value: settingValue(key, value),
		})),
	};
};

/* What restoring changes */

export interface Change {
	/** What it is about, such as "Collection RPG" */
	about: string;
	/** What becomes of it */
	change: string;
}

const same = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b);

const listed = (names: string[]) =>
	names.length > 4
		? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`
		: names.join(", ");

/** What going back from `now` to `then` does. Play time never goes back. */
export const changesTo = (
	rawThen: unknown,
	rawNow: unknown,
	names: Names,
): Change[] => {
	const then = parse(rawThen);
	const now = parse(rawNow);
	const { ofId, ofGame } = namer([then, now], names);
	const changes: Change[] = [];
	const add = (about: string, change: string) =>
		changes.push({ about, change });

	const missing = <T>(from: T[], other: T[], key: (item: T) => string) => {
		const there = new Set(other.map(key));
		return from.filter((item) => !there.has(key(item)));
	};
	const games = (about: string, before: ShelfGame[], after: ShelfGame[]) => {
		const back = missing(before, after, ({ key }) => key).map(ofGame);
		const gone = missing(after, before, ({ key }) => key).map(ofGame);
		if (back.length) add(about, `gets back ${listed(back)}`);
		if (gone.length) add(about, `loses ${listed(gone)}`);
	};

	const byId = ({ id }: { id: string }) => id;
	for (const { name, games } of missing(
		then.shelf.collections,
		now.shelf.collections,
		byId,
	))
		add(
			`Collection ${name}`,
			`comes back with ${games.length} game${games.length === 1 ? "" : "s"}`,
		);
	for (const { name } of missing(
		now.shelf.collections,
		then.shelf.collections,
		byId,
	))
		add(`Collection ${name}`, "goes away");
	for (const before of then.shelf.collections) {
		const after = now.shelf.collections.find(({ id }) => id === before.id);
		if (!after) continue;
		if (after.name !== before.name)
			add(`Collection ${after.name}`, `is called ${before.name} again`);
		games(`Collection ${before.name}`, before.games, after.games);
	}
	games("Favourites", then.shelf.favourites, now.shelf.favourites);

	const byUrl = ({ url }: { url: string }) => url;
	for (const { name, url } of missing(then.registries, now.registries, byUrl))
		add(`Registry ${name || url}`, "comes back, once you add it in a launcher");
	for (const { name, url } of missing(now.registries, then.registries, byUrl))
		add(`Registry ${name || url}`, "goes away");

	for (const key of new Set([
		...Object.keys(then.settings),
		...Object.keys(now.settings),
	]))
		if (then.settings[key] !== now.settings[key])
			add(
				settingName(key),
				`goes from ${settingValue(key, now.settings[key])} back to ${settingValue(key, then.settings[key])}`,
			);

	for (const id of new Set([
		...Object.keys(then.games),
		...Object.keys(now.games),
	])) {
		const choices = (data: Data) => {
			const {
				playtime: _,
				name: __,
				...rest
			} = gameSchema.parse(data.games[id] ?? {});
			return rest;
		};
		const { customName, note, modProfiles, ...others } = choices(then);
		const after = choices(now);
		const { customName: _, note: __, modProfiles: ___, ...othersAfter } = after;
		const parts = [
			customName !== after.customName && "its name",
			note !== after.note && "its note",
			!same(modProfiles, after.modProfiles) && "its mod profiles",
			[...new Set([...Object.keys(others), ...Object.keys(othersAfter)])].some(
				(key) => !same(others[key], othersAfter[key]),
			) && "its backup settings",
		].filter((part) => part !== false);
		if (parts.length) add(ofId(id), `goes back to ${parts.join(", ")}`);
	}
	return changes;
};

const recordSchema = z.record(z.string(), z.unknown()).catch({});

/**
 * An earlier version to save over `now`: as it was, but with the play time of
 * now, which is a count of what happened and not a choice to undo.
 */
export const restored = (then: unknown, now: unknown) => {
	const old = recordSchema.parse(then);
	const before = recordSchema.parse(old.games);
	const after = recordSchema.parse(recordSchema.parse(now).games);
	const games = [...new Set([...Object.keys(before), ...Object.keys(after)])]
		.map((id) => {
			const { playtime: _, ...choices } = recordSchema.parse(before[id]);
			const { playtime } = recordSchema.parse(after[id]);
			return [id, playtime ? { ...choices, playtime } : choices] as const;
		})
		.filter(([, game]) => Object.keys(game).length);
	return { ...old, games: Object.fromEntries(games) };
};
