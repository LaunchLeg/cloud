import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { readConfig } from "../server/config.ts";
import { attempts, passwords, sessions } from "../server/db/schema.ts";
import { openProviders } from "../server/oauth.ts";
import { networkOf } from "../server/services/attempts.ts";
import { createLoginLink, findUser } from "../server/services/users.ts";
import { startOidc } from "./oidc.ts";
import { ORIGIN, startServer } from "./server.ts";

let oidc: Awaited<ReturnType<typeof startOidc>>;
let server: Awaited<ReturnType<typeof startServer>>;
type Browser = ReturnType<typeof server.browser>;
beforeAll(async () => {
	oidc = await startOidc();
	const config = readConfig({
		PUBLIC_URL: ORIGIN,
		OIDC_ISSUER: oidc.issuer,
		OIDC_CLIENT_ID: "client",
		OIDC_CLIENT_SECRET: "secret",
	});
	server = await startServer({}, openProviders(config));
});
afterAll(async () => {
	oidc.close();
	await server.close();
});
beforeEach(() => server.db.delete(attempts));

const PASSWORD = "correct horse";
const errorOf = async (response: Response) => [
	response.status,
	((await response.json()) as { error: string }).error,
];
const idOf = async (name: string) =>
	(await findUser(server.db, name))?.id as string;
const signIn = (
	username: string,
	password = PASSWORD,
	{ page = server.browser(), from = "" } = {},
) =>
	page(
		"POST",
		"/login/password",
		{ username, password },
		from ? { "X-Forwarded-For": from } : {},
	);
const withPassword = async (username: string) => {
	const page = await server.signUp(username);
	expect(
		(await page("PUT", "/me/password", { password: PASSWORD })).status,
	).toBe(204);
	return page;
};
/** As if they had signed in a while ago. */
const age = async (username: string) =>
	server.db
		.update(sessions)
		.set({ createdAt: new Date(Date.now() - 3_600_000) })
		.where(eq(sessions.userId, await idOf(username)));

test("a username and its password sign in", async () => {
	await withPassword("anna");
	const page = server.browser();
	expect((await signIn(" Anna ", PASSWORD, { page })).status).toBe(204);
	expect(await (await page("GET", "/me")).json()).toMatchObject({
		username: "anna",
	});
	const [kept] = await server.db.select().from(passwords);
	expect(kept?.hash).toMatch(/^scrypt\$32768\$8\$3\$/);
	expect(kept?.hash).not.toContain(PASSWORD);
});

test("a wrong password, no password and nobody look the same", async () => {
	await withPassword("berta");
	await server.signUp("bare");
	for (const [name, password] of [
		["berta", "wrong password"],
		["bare", PASSWORD],
		["nobody", PASSWORD],
		["not a name!", ""],
	] as const)
		expect(await errorOf(await signIn(name, password))).toEqual([
			401,
			"password_wrong",
		]);
});

test("too many wrong passwords stop the right one, for that name alone", async () => {
	await withPassword("target");
	await withPassword("bystander");
	const tries = await Promise.all(
		Array.from({ length: 12 }, () => signIn("target", "wrong password")),
	);
	expect(tries.filter(({ status }) => status === 401)).toHaveLength(10);
	expect(await errorOf(await signIn("target"))).toEqual([
		429,
		"too_many_attempts",
	]);
	expect((await signIn("bystander")).status).toBe(204);
	await server.db.update(attempts).set({ resetAt: new Date(0) });
	expect((await signIn("target")).status).toBe(204);
});

test("one address can't try name after name, whatever it claims to be", async () => {
	await withPassword("visitor");
	const from = "203.0.113.7";
	await server.db.insert(attempts).values({
		key: `address:${from}`,
		count: 50,
		resetAt: new Date(Date.now() + 60_000),
	});
	expect(
		(await signIn("visitor", PASSWORD, { from: `198.51.100.1, ${from}` }))
			.status,
	).toBe(429);
	expect(
		(await signIn("visitor", PASSWORD, { from: "198.51.100.1" })).status,
	).toBe(204);
	expect(networkOf("2001:db8::1")).toBe(networkOf("2001:db8:0:0:ffff::2"));
	expect(networkOf("2001:db8:1::1")).not.toBe(networkOf("2001:db8:2::1"));
	expect(networkOf("::ffff:203.0.113.7")).toBe(from);
});

test("a new password needs the current one, and signs other browsers out", async () => {
	const page = await withPassword("changer");
	const other = server.browser();
	await signIn("changer", PASSWORD, { page: other });
	await age("changer");
	const change = (body: object) => page("PUT", "/me/password", body);
	const password = "another secret";
	expect(await errorOf(await change({ password }))).toEqual([
		400,
		"password_needed",
	]);
	expect(
		await errorOf(await change({ password, current: "wrong password" })),
	).toEqual([400, "current_wrong"]);
	expect(
		await errorOf(await change({ password: "short", current: PASSWORD })),
	).toEqual([400, "password_short"]);
	expect((await change({ password, current: PASSWORD })).status).toBe(204);
	expect((await page("GET", "/me")).status).toBe(200);
	expect((await other("GET", "/me")).status).toBe(401);
	expect((await signIn("changer")).status).toBe(401);
	expect((await signIn("changer", password)).status).toBe(204);
});

test("a sign-in link is enough to replace a forgotten password, a launcher isn't", async () => {
	const owner = await withPassword("forgetful");
	const launcher = await server.connect(owner);
	const { url } = (await (await launcher("POST", "/panel-link")).json()) as {
		url: string;
	};
	const opened = server.browser();
	await opened("POST", "/login", { token: url.split("#")[1] });
	expect(
		await errorOf(
			await opened("PUT", "/me/password", { password: "taken over it" }),
		),
	).toEqual([400, "password_needed"]);

	const page = server.browser();
	const token = await createLoginLink(server.db, await idOf("forgetful"));
	await page("POST", "/login", { token });
	expect(
		(await page("PUT", "/me/password", { password: "remember this" })).status,
	).toBe(204);
});

/** Goes to the provider and back; where the browser ends up. */
const travel = async (page: Browser, path: string, to = "/account") => {
	const started = await page("POST", path, { to });
	const { url } = (await started.json()) as { url: string };
	const sent = await fetch(url, { redirect: "manual" });
	const back = new URL(sent.headers.get("Location") as string);
	expect(back.origin).toBe(ORIGIN);
	const callback = back.pathname.replace("/api/panel", "") + back.search;
	const response = await page("GET", callback);
	expect(response.status).toBe(302);
	return { at: response.headers.get("Location"), callback };
};
const link = (page: Browser) => travel(page, "/me/identities/oidc");
const enter = (page: Browser, to?: string) => travel(page, "/oauth/oidc", to);

test("an account elsewhere signs in once linked, and never makes an account", async () => {
	oidc.as = { sub: "carol", preferred_username: "carol-there" };
	const stranger = server.browser();
	expect((await enter(stranger, "/connect?a=b")).at).toBe(
		`${ORIGIN}/connect?a=b&problem=identity_unknown`,
	);
	expect((await stranger("GET", "/me")).status).toBe(401);

	const carol = await server.signUp("carol");
	expect((await link(carol)).at).toBe(`${ORIGIN}/account`);
	expect(await (await carol("GET", "/me/methods")).json()).toMatchObject({
		password: false,
		identities: [{ provider: "oidc", name: "carol-there" }],
	});
	expect((await enter(stranger, "/connect?a=b")).at).toBe(
		`${ORIGIN}/connect?a=b`,
	);
	expect(await (await stranger("GET", "/me")).json()).toMatchObject({
		username: "carol",
	});

	const thief = await server.signUp("thief");
	expect((await link(thief)).at).toContain("problem=identity_taken");
});

test("coming back counts once, in the browser that left, for who left", async () => {
	oidc.as = { sub: "dora", preferred_username: "dora" };
	const dora = await server.signUp("dora");
	const { callback } = await link(dora);
	const again = await dora("GET", callback);
	expect(again.headers.get("Location")).toContain("problem=oauth_expired");
	const elsewhere = await server.browser()("GET", callback);
	expect(elsewhere.headers.get("Location")).toContain("problem=oauth_expired");
	expect(elsewhere.headers.get("Set-Cookie") ?? "").not.toContain("session=");

	const page = server.browser();
	await page("POST", "/oauth/oidc", { to: "/" });
	const forged = await page("GET", "/oauth/oidc/callback?code=x&state=y");
	expect(forged.headers.get("Location")).toContain("problem=oauth_expired");
	expect((await page("POST", "/oauth/nothing", {})).status).toBe(404);
	expect((await page("POST", "/me/identities/oidc", {})).status).toBe(401);
});

test("signing in elsewhere never leads to another site", async () => {
	oidc.as = { sub: "carol", preferred_username: "carol-there" };
	for (const to of [
		"//evil.test",
		"/\\evil.test",
		"https://evil.test/",
		"/.//evil.test",
		"javascript:alert(1)",
	]) {
		const { at } = await enter(server.browser(), to);
		expect(new URL(at as string).origin, to).toBe(ORIGIN);
	}
});

test("the last way to sign in stays", async () => {
	oidc.as = { sub: "erik", preferred_username: "erik" };
	const erik = await withPassword("erik");
	const drop = (path: string) => erik("DELETE", path, {});
	expect(await errorOf(await drop("/me/password"))).toEqual([
		409,
		"last_method",
	]);
	await link(erik);
	expect((await drop("/me/identities/password")).status).toBe(404);
	expect((await drop("/me/password")).status).toBe(204);
	expect(await errorOf(await drop("/me/identities/oidc"))).toEqual([
		409,
		"last_method",
	]);
});

test("someone suspended can't sign in either way", async () => {
	const boss = await server.owner();
	oidc.as = { sub: "frank", preferred_username: "frank" };
	const frank = await withPassword("frank");
	await link(frank);
	await boss("PATCH", `/admin/users/${await idOf("frank")}`, {
		status: "suspended",
	});
	expect(await errorOf(await signIn("frank"))).toEqual([403, "suspended"]);
	expect((await enter(server.browser())).at).toContain("problem=suspended");
});

test("a provider needs its whole configuration", () => {
	const read = (env: Record<string, string>) => () =>
		readConfig({ PUBLIC_URL: ORIGIN, ...env });
	expect(read({ DISCORD_CLIENT_ID: "a" })).toThrow("DISCORD_CLIENT_SECRET");
	expect(read({ OIDC_CLIENT_ID: "a", OIDC_CLIENT_SECRET: "b" })).toThrow(
		"OIDC_ISSUER",
	);
	expect(read({ OIDC_ISSUER: "http://id.example.com" })).toThrow("https");
	const config = read({
		DISCORD_CLIENT_ID: "a",
		DISCORD_CLIENT_SECRET: "b",
		GITHUB_CLIENT_ID: "a",
		GITHUB_CLIENT_SECRET: "b",
	})();
	expect(config.PASSWORDS).toBe(false);
	expect(openProviders(config).map(({ id }) => id)).toEqual([
		"discord",
		"github",
	]);
});
