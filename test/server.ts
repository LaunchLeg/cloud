import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { createApp } from "../server/app.ts";
import { OWN_LOOK } from "../server/brand.ts";
import type { Context } from "../server/context.ts";
import { type Db, openDb } from "../server/db/index.ts";
import { openLocalDb } from "../server/db/memory.ts";
import type { Provider } from "../server/oauth.ts";
import { challengeOf } from "../server/services/tokens.ts";
import { createInvite, ownerInvite } from "../server/services/users.ts";
import { localStorage } from "../server/storage/local.ts";
import type { Registration } from "../shared/schemas.ts";

export const ORIGIN = "https://cloud.test";
export const MB = 1024 * 1024;

/** A real Postgres when TEST_DATABASE_URL names one, in a database of its own. */
const testDb = async (): Promise<{ db: Db; close: () => Promise<unknown> }> => {
	const url = process.env.TEST_DATABASE_URL;
	if (!url) return openLocalDb();
	const name = `test_${randomUUID().replaceAll("-", "")}`;
	const admin = new pg.Client(url);
	await admin.connect();
	await admin.query(`create database ${name}`);
	const own = new URL(url);
	own.pathname = `/${name}`;
	const { db, close } = await openDb(own.href);
	return {
		db,
		close: async () => {
			await close();
			await admin.query(`drop database ${name}`);
			await admin.end();
		},
	};
};

export const startServer = async (
	limits = {},
	providers: Provider[] = [],
	registration: Registration = "invite",
	change: Partial<Context> = {},
) => {
	const { db, close } = await testDb();
	const dir = await mkdtemp(join(tmpdir(), "launchleg-cloud-"));
	const storage = await localStorage(dir);
	const context: Context = {
		db,
		storage,
		origin: ORIGIN,
		name: "LaunchLeg Cloud",
		brand: OWN_LOOK,
		privacyUrl: null,
		termsUrl: null,
		scheme: null,
		limits: {
			quota: 10 * MB,
			maxBackup: 5 * MB,
			keep: 3,
			total: null,
			accounts: null,
			...limits,
		},
		accountsPerAddress: 2,
		inactiveMonths: null,
		registration,
		signIn: { passwords: true, providers },
		...change,
	};
	const app = createApp(context);

	/** A browser: keeps its cookie and says where it is. */
	const browser = () => {
		const cookies = new Map<string, string>();
		return async (
			method: string,
			path: string,
			body?: unknown,
			headers: Record<string, string> = {},
		) => {
			const response = await app.request(`/api/panel${path}`, {
				method,
				headers: {
					Origin: ORIGIN,
					Cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
					...(body !== undefined && { "Content-Type": "application/json" }),
					...headers,
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			for (const set of response.headers.getSetCookie()) {
				const [name = "", value = ""] = (set.split(";")[0] ?? "").split("=");
				if (value) cookies.set(name, value);
				else cookies.delete(name);
			}
			return response;
		};
	};
	type Browser = ReturnType<typeof browser>;

	const signUp = async (username: string, token?: string) => {
		const page = browser();
		const response = await page("POST", "/invite", {
			token: token ?? (await createInvite(db)),
			username,
		});
		if (response.status !== 204) throw new Error(await response.text());
		return page;
	};
	const owner = async () => signUp("boss", await ownerInvite(db));

	const verifier = "v".repeat(43);
	const request = {
		name: "PC",
		challenge: challengeOf(verifier),
		state: "s".repeat(32),
		scheme: "launchleg",
		scopes: ["profile", "data", "saves"],
	};
	/** A launcher connected by someone signed in. */
	const connect = async (page: Browser, change = {}) => {
		const allowed = await page("POST", "/connect", { ...request, ...change });
		const { code } = (await allowed.json()) as { code: string };
		const response = await app.request("/api/v1/connect/token", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ code, verifier }),
		});
		const { token } = (await response.json()) as { token: string };
		return (method: string, path: string, init: RequestInit = {}) =>
			app.request(`/api/v1${path}`, {
				...init,
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
					...init.headers,
				},
			});
	};
	type Launcher = Awaited<ReturnType<typeof connect>>;

	/** Announces a backup; `send` its file to finish it. */
	const announce = (launcher: Launcher, content: Buffer, change = {}) =>
		launcher("POST", "/backups", {
			body: JSON.stringify({ ...backupOf(content), ...change }),
		});
	const send = (launcher: Launcher, id: string, content: Buffer) =>
		launcher("PUT", `/backups/${id}/content`, {
			body: new Uint8Array(content),
		});
	const upload = async (launcher: Launcher, content: Buffer, change = {}) => {
		const { id } = (await (
			await announce(launcher, content, change)
		).json()) as { id: string };
		await send(launcher, id, content);
		return id;
	};

	return {
		app,
		context,
		db,
		storage,
		browser,
		signUp,
		owner,
		connect,
		request,
		verifier,
		announce,
		send,
		upload,
		close: async () => {
			await close();
			await rm(dir, { recursive: true, force: true });
		},
	};
};

type Browser = ReturnType<Awaited<ReturnType<typeof startServer>>["browser"]>;

/** Goes to the provider and back; where the browser ends up. */
export const travel = async (page: Browser, path: string, to = "/account") => {
	const started = await page("POST", path, { to });
	const { url } = (await started.json()) as { url: string };
	const sent = await fetch(url, { redirect: "manual" });
	const back = new URL(sent.headers.get("Location") as string);
	if (back.origin !== ORIGIN) throw new Error(`Sent to ${back.origin}`);
	const callback = back.pathname.replace("/api/panel", "") + back.search;
	const response = await page("GET", callback);
	if (response.status !== 302) throw new Error(await response.text());
	return { at: response.headers.get("Location"), callback };
};
export const sha256 = (content: Buffer) =>
	createHash("sha256").update(content).digest("hex");

export const backupOf = (content: Buffer) => ({
	registryUrl: "https://games.test/registry.json",
	appId: "alpha",
	appName: "Alpha",
	instanceId: "main",
	file: "2026-12-29 10-00-00.zip",
	size: content.length,
	sha256: sha256(content),
	digest: "d".repeat(64),
	reason: "session",
	files: 1,
	madeAt: 1000,
	savedAt: 900,
	computerId: "c".repeat(32),
	computerName: "PC",
});

/** The keys in the storage. */
export const keysOf = async (
	storage: Awaited<ReturnType<typeof localStorage>>,
) => {
	const keys: string[] = [];
	for await (const { key } of storage.list("")) keys.push(key);
	return keys;
};
