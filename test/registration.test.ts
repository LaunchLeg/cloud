import { afterAll, beforeAll, expect, test } from "vitest";
import { readConfig } from "../server/config.ts";
import { signups } from "../server/db/schema.ts";
import { openProviders } from "../server/oauth.ts";
import { forgetExpired } from "../server/services/access.ts";
import { countUsers, findUser } from "../server/services/users.ts";
import { startOidc } from "./oidc.ts";
import { ORIGIN, startServer, travel } from "./server.ts";

let oidc: Awaited<ReturnType<typeof startOidc>>;
let server: Awaited<ReturnType<typeof startServer>>;
type Browser = ReturnType<typeof server.browser>;
let boss: Browser;
beforeAll(async () => {
	oidc = await startOidc();
	const config = readConfig({
		PUBLIC_URL: ORIGIN,
		REGISTRATION: "open",
		PRIVACY_URL: "https://example.com/privacy",
		OIDC_ISSUER: oidc.issuer,
		OIDC_CLIENT_ID: "client",
		OIDC_CLIENT_SECRET: "secret",
	});
	server = await startServer({}, openProviders(config), config.REGISTRATION, {
		privacyUrl: config.PRIVACY_URL,
	});
	boss = await server.owner();
});
afterAll(async () => {
	oidc.close();
	await server.close();
});

const errorOf = async (response: Response) => [
	response.status,
	((await response.json()) as { error: string }).error,
];
/** Comes back from the provider as `name`. */
const arrive = async (name: string, page = server.browser()) => {
	oidc.as = { sub: name, preferred_username: name };
	const { at } = await travel(page, "/oauth/oidc", "/connect?a=b");
	return { page, at };
};
const offered = async (page: Browser) =>
	(await (await page("GET", "/sign-in")).json()) as {
		open: boolean;
		signup: object | null;
	};
const set = (registration: string) =>
	boss("PUT", "/admin/settings/registration", { registration });

test("someone new chooses a username, and signs in with that account from then on", async () => {
	const { page, at } = await arrive("Żaneta K");
	expect(at).toBe(`${ORIGIN}/connect?a=b`);
	expect((await page("GET", "/me")).status).toBe(401);
	expect(await offered(page)).toMatchObject({
		open: true,
		signup: { provider: "oidc", name: "Żaneta K", username: "zaneta-k" },
	});
	expect(await findUser(server.db, "zaneta-k")).toBeUndefined();

	expect((await page("POST", "/signup", { username: "zaneta" })).status).toBe(
		204,
	);
	expect(await (await page("GET", "/me")).json()).toMatchObject({
		username: "zaneta",
		role: "member",
	});
	expect(await (await page("GET", "/me/methods")).json()).toMatchObject({
		password: false,
		identities: [{ provider: "oidc", name: "Żaneta K" }],
	});
	expect((await offered(page)).signup).toBeNull();

	const { page: elsewhere } = await arrive("Żaneta K");
	expect(await (await elsewhere("GET", "/me")).json()).toMatchObject({
		username: "zaneta",
	});
});

test("a name that is taken leaves no account, and another can be chosen", async () => {
	const { page } = await arrive("rival");
	expect(
		await errorOf(await page("POST", "/signup", { username: "boss" })),
	).toEqual([409, "username_taken"]);
	expect(
		await errorOf(await page("POST", "/signup", { username: "admin" })),
	).toEqual([400, "username_reserved"]);
	expect((await page("POST", "/signup", { username: "rival" })).status).toBe(
		204,
	);
});

test("one account elsewhere makes one here", async () => {
	const { page: first } = await arrive("double");
	const { page: second } = await arrive("double");
	expect((await first("POST", "/signup", { username: "double" })).status).toBe(
		204,
	);
	expect(
		await errorOf(await second("POST", "/signup", { username: "double2" })),
	).toEqual([409, "identity_taken"]);
	expect(await findUser(server.db, "double2")).toBeUndefined();
});

test("only the browser that came back can go on, for a while", async () => {
	const join = (page: Browser) => page("POST", "/signup", { username: "late" });
	expect(await errorOf(await join(server.browser()))).toEqual([
		410,
		"signup_expired",
	]);
	const { page: cancelled } = await arrive("late");
	expect((await cancelled("DELETE", "/signup")).status).toBe(204);
	expect((await offered(cancelled)).signup).toBeNull();
	expect((await join(cancelled)).status).toBe(410);

	const { page: slow } = await arrive("late");
	await server.db.update(signups).set({ expiresAt: new Date(0) });
	expect((await offered(slow)).signup).toBeNull();
	expect((await join(slow)).status).toBe(410);
	await forgetExpired(server.db);
	expect(await server.db.select().from(signups)).toEqual([]);
});

test("the owner closes it at once, also for who is choosing a name", async () => {
	const { page } = await arrive("waiting");
	expect((await set("invite")).status).toBe(204);
	expect(await offered(page)).toMatchObject({ open: false, signup: null });
	expect(
		await errorOf(await page("POST", "/signup", { username: "waiting" })),
	).toEqual([403, "registration_closed"]);
	expect((await arrive("stranger")).at).toContain("problem=identity_unknown");
	await server.signUp("invited");

	expect((await set("open")).status).toBe(204);
	expect(await offered(page)).toMatchObject({ open: true });
	expect((await set("everyone")).status).toBe(400);
});

test("only the owner changes it", async () => {
	const member = await server.signUp("member");
	expect(
		(
			await member("PUT", "/admin/settings/registration", {
				registration: "invite",
			})
		).status,
	).toBe(403);
});

test("once there are enough accounts, only the owner adds people", async () => {
	const limit = (accounts: number | null) =>
		boss("PUT", "/admin/settings", {
			quotaMb: null,
			maxBackupMb: null,
			keep: null,
			totalMb: null,
			accounts,
		});
	const { page: first } = await arrive("last-a");
	const { page: second } = await arrive("last-b");
	const people = await countUsers(server.db);
	await limit(people + 1);
	const answers = await Promise.all([
		first("POST", "/signup", { username: "last-a" }),
		second("POST", "/signup", { username: "last-b" }),
	]);
	expect(answers.map(({ status }) => status).sort()).toEqual([204, 403]);
	expect((await offered(server.browser())).open).toBe(false);
	expect((await arrive("last-c")).at).toContain("problem=accounts_full");
	await server.signUp("extra");
	expect(await countUsers(server.db)).toBe(people + 2);
	await limit(null);
});

test("one address makes only so many accounts in a day", async () => {
	const join = async (name: string, from: string, username = name) =>
		(await arrive(name)).page(
			"POST",
			"/signup",
			{ username },
			{ "X-Forwarded-For": from },
		);
	expect((await join("flood-a", "203.0.113.9")).status).toBe(204);
	// Made no account, so it doesn't count
	expect((await join("flood-x", "203.0.113.9", "boss")).status).toBe(409);
	expect((await join("flood-b", "203.0.113.9")).status).toBe(204);
	expect(await errorOf(await join("flood-c", "203.0.113.9"))).toEqual([
		429,
		"too_many_accounts",
	]);
	expect((await join("flood-d", "203.0.113.10")).status).toBe(204);
});

test("it needs a way to sign in with an account elsewhere", async () => {
	expect(() =>
		readConfig({ PUBLIC_URL: ORIGIN, REGISTRATION: "open", PASSWORDS: "true" }),
	).toThrow("REGISTRATION");
	expect(() =>
		readConfig({
			PUBLIC_URL: ORIGIN,
			REGISTRATION: "open",
			GITHUB_CLIENT_ID: "a",
			GITHUB_CLIENT_SECRET: "b",
		}),
	).toThrow("PRIVACY_URL");
	expect(readConfig({ PUBLIC_URL: ORIGIN }).REGISTRATION).toBe("invite");

	const bare = await startServer();
	try {
		const owner = await bare.owner();
		expect(
			await errorOf(
				await owner("PUT", "/admin/settings/registration", {
					registration: "open",
				}),
			),
		).toEqual([400, "registration_no_provider"]);
	} finally {
		await bare.close();
	}
});
