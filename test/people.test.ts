import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { invites, passwords } from "../server/db/schema.ts";
import { findUser } from "../server/services/users.ts";
import { MB, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let boss: Awaited<ReturnType<typeof server.owner>>;
type Browser = typeof boss;
beforeAll(async () => {
	server = await startServer();
	boss = await server.owner();
});
afterAll(() => server.close());

const GIVEN = "given by the owner";
const OWN = "chosen by themselves";
const DAY = 86_400_000;

const errorOf = async (response: Response) => [
	response.status,
	((await response.json()) as { error: string }).error,
];
const create = async (username: string, change = {}) =>
	(await (
		await boss("POST", "/admin/users", { username, ...change })
	).json()) as { id: string; url: string | null };
const temporary = (username: string) =>
	create(username, { given: { password: GIVEN, temporary: true } });
const signIn = (username: string, password: string, page = server.browser()) =>
	page("POST", "/login/password", { username, password });
const signedIn = async (username: string, password: string) => {
	const page = server.browser();
	expect((await signIn(username, password, page)).status).toBe(204);
	return page;
};
const me = async (page: Browser) => (await page("GET", "/me")).json();

test("nothing works with a temporary password until they choose their own", async () => {
	const { url } = await temporary("temp");
	expect(url).toBeNull();
	const page = await signedIn("temp", GIVEN);
	expect(await me(page)).toMatchObject({ choosePassword: true });
	for (const response of await Promise.all([
		page("GET", "/backups"),
		page("GET", "/devices"),
		page("PATCH", "/me", { username: "other" }),
		page("DELETE", "/me", { username: "temp" }),
		page("POST", "/connect", server.request),
		page("POST", "/sign-in-code"),
		page("POST", "/me/identities/oidc", { to: "/" }),
		page("GET", "/admin/users"),
	]))
		expect(await errorOf(response)).toEqual([403, "password_temporary"]);

	expect(
		await errorOf(await page("PUT", "/me/password", { password: GIVEN })),
	).toEqual([400, "password_same"]);
	expect((await page("PUT", "/me/password", { password: OWN })).status).toBe(
		204,
	);
	expect(await me(page)).toMatchObject({ choosePassword: false });
	expect((await page("GET", "/backups")).status).toBe(200);
	expect((await signIn("temp", GIVEN)).status).toBe(401);
	await signedIn("temp", OWN);
});

test("someone with a temporary password can sign out", async () => {
	await temporary("leaving");
	const page = await signedIn("leaving", GIVEN);
	expect((await page("POST", "/logout")).status).toBe(204);
	expect((await page("GET", "/me")).status).toBe(401);
});

test("an unused temporary password stops working", async () => {
	const { id } = await temporary("late");
	await server.db
		.update(passwords)
		.set({ changedAt: new Date(Date.now() - 8 * DAY) })
		.where(eq(passwords.userId, id));
	expect(await errorOf(await signIn("late", GIVEN))).toEqual([
		403,
		"password_expired",
	]);
	expect((await signIn("late", "a wrong password")).status).toBe(401);
});

test("an account can be made with a lasting password or a link", async () => {
	await create("lasting", {
		displayName: "Lasting",
		quotaMb: 7,
		given: { password: GIVEN, temporary: false },
	});
	expect(await me(await signedIn("lasting", GIVEN))).toMatchObject({
		displayName: "Lasting",
		choosePassword: false,
		storage: { quotaBytes: 7 * MB },
	});
	const { url } = await create("linked");
	const token = url?.split("#")[1]?.replace(/^.*=/, "");
	const page = server.browser();
	expect((await page("POST", "/login", { token })).status).toBe(204);
	expect(await me(page)).toMatchObject({ username: "linked" });
});

test("a taken or bad name, or a short password, makes no account", async () => {
	const make = (body: unknown) => boss("POST", "/admin/users", body);
	expect(await errorOf(await make({ username: "BOSS" }))).toEqual([
		409,
		"username_taken",
	]);
	expect((await make({ username: "a b" })).status).toBe(400);
	const given = { password: "short", temporary: true };
	expect((await make({ username: "shorty", given })).status).toBe(400);
	expect(await findUser(server.db, "shorty")).toBeUndefined();
});

test("a reset password signs their browsers out, but never the owner's", async () => {
	const page = await server.signUp("forgot");
	const id = (await findUser(server.db, "forgot"))?.id;
	const given = { password: GIVEN, temporary: true };
	expect((await boss("PUT", `/admin/users/${id}/password`, given)).status).toBe(
		204,
	);
	expect((await page("GET", "/me")).status).toBe(401);
	expect(await me(await signedIn("forgot", GIVEN))).toMatchObject({
		choosePassword: true,
	});
	const owner = (await findUser(server.db, "boss"))?.id;
	expect(
		(await boss("PUT", `/admin/users/${owner}/password`, given)).status,
	).toBe(404);
});

test("the owner renames someone, not to a name in use", async () => {
	const { id } = await create("before");
	const change = (body: unknown) => boss("PATCH", `/admin/users/${id}`, body);
	expect((await change({ username: "after" })).status).toBeLessThan(300);
	expect((await findUser(server.db, "after"))?.id).toBe(id);
	expect(await errorOf(await change({ username: "boss" }))).toEqual([
		409,
		"username_taken",
	]);
});

test("an invitation brings its space, its time and a password of their own", async () => {
	const answer = await boss("POST", "/admin/invites", {
		note: "Ola",
		quotaMb: 3,
		days: 7,
	});
	const { url } = (await answer.json()) as { url: string };
	const [invite] = await server.db
		.select()
		.from(invites)
		.where(eq(invites.note, "Ola"));
	const left = Number(invite?.expiresAt) - Date.now();
	expect(left).toBeGreaterThan(6.9 * DAY);
	expect(left).toBeLessThanOrEqual(7 * DAY);
	const token = url.split("#")[1]?.replace(/^.*=/, "");
	const page = server.browser();
	const join = { token, username: "ola", password: OWN };
	expect((await page("POST", "/invite", join)).status).toBe(204);
	expect(await me(await signedIn("ola", OWN))).toMatchObject({
		choosePassword: false,
		storage: { quotaBytes: 3 * MB },
	});
	expect((await boss("POST", "/admin/invites", { days: 365 })).status).toBe(
		400,
	);
});

test("only the owner makes accounts and gives passwords", async () => {
	const page = await server.signUp("plain");
	const id = (await findUser(server.db, "plain"))?.id;
	const given = { password: GIVEN, temporary: false };
	for (const response of [
		await page("POST", "/admin/users", { username: "sneaky", given }),
		await page("PUT", `/admin/users/${id}/password`, given),
	])
		expect(response.status).toBe(403);
});
