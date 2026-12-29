import { afterAll, beforeAll, expect, test } from "vitest";
import { invites, loginLinks } from "../server/db/schema.ts";
import {
	createInvite,
	createLoginLink,
	findUser,
	ownerInvite,
} from "../server/services/users.ts";
import { keysOf, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let boss: Awaited<ReturnType<typeof server.owner>>;
beforeAll(async () => {
	server = await startServer();
	boss = await server.owner();
});
afterAll(() => server.close());

const errorOf = async (response: Response) => [
	response.status,
	((await response.json()) as { error: string }).error,
];
const idOf = async (name: string) =>
	(await findUser(server.db, name))?.id as string;
const past = new Date(Date.now() - 1000);

test("there is one owner, made by the first link", async () => {
	expect(await (await boss("GET", "/me")).json()).toMatchObject({
		username: "boss",
		role: "owner",
	});
	expect(await ownerInvite(server.db)).toBeUndefined();
	const late = await createInvite(server.db, { role: "owner" });
	await expect(server.signUp("second", late)).rejects.toThrow();
});

test("an invitation makes one account", async () => {
	const token = await createInvite(server.db);
	const page = await server.signUp("Anna", token);
	expect(await (await page("GET", "/me")).json()).toMatchObject({
		username: "anna",
		role: "member",
	});
	const again = await server.browser()("POST", "/invite", {
		token,
		username: "other",
	});
	expect(await errorOf(again)).toEqual([410, "link_expired"]);
});

test("a name that can't be had leaves the invitation", async () => {
	await server.signUp("taken");
	const token = await createInvite(server.db);
	const tryName = async (username: string) =>
		errorOf(await server.browser()("POST", "/invite", { token, username }));
	expect(await tryName("TAKEN")).toEqual([409, "username_taken"]);
	expect(await tryName("Admin")).toEqual([400, "username_reserved"]);
	expect(await tryName("ab")).toEqual([400, "username_invalid"]);
	expect(await tryName("żółw")).toEqual([400, "username_invalid"]);
	await server.signUp("free-name", token);
});

test("another name keeps the account", async () => {
	const page = await server.signUp("before");
	const launcher = await server.connect(page);
	const id = await idOf("before");
	await page("PATCH", "/me", { username: "after", displayName: " After " });
	expect(await (await launcher("GET", "/me")).json()).toMatchObject({
		id,
		username: "after",
		displayName: "After",
	});
	expect(
		await errorOf(await page("PATCH", "/me", { username: "boss" })),
	).toEqual([409, "username_taken"]);
});

test("a sign-in link works once, and not after its time", async () => {
	await server.signUp("linked");
	const id = await idOf("linked");
	const token = await createLoginLink(server.db, id);
	const page = server.browser();
	expect((await page("POST", "/login", { token })).status).toBe(204);
	expect((await page("GET", "/me")).status).toBe(200);
	expect(
		await errorOf(await server.browser()("POST", "/login", { token })),
	).toEqual([410, "link_expired"]);

	const late = await createLoginLink(server.db, id);
	await server.db.update(loginLinks).set({ expiresAt: past });
	expect((await page("POST", "/login", { token: late })).status).toBe(410);
	const invite = await createInvite(server.db);
	await server.db.update(invites).set({ expiresAt: past });
	await expect(server.signUp("tardy", invite)).rejects.toThrow();
});

test("a code signs in on another computer, once", async () => {
	const page = await server.signUp("mover");
	const codeOf = async () =>
		((await (await page("POST", "/sign-in-code")).json()) as { code: string })
			.code;
	const enter = (code: string, other = server.browser()) =>
		other("POST", "/login/code", { code });
	const code = await codeOf();
	expect(code).toMatch(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/);

	const other = server.browser();
	const typed = ` ${code.toLowerCase().replace("-", " ").replaceAll("0", "o").replaceAll("1", "l")} `;
	expect((await enter(typed, other)).status).toBe(204);
	expect(await (await other("GET", "/me")).json()).toMatchObject({
		username: "mover",
	});
	for (const wrong of [code, "00000-00000", "nonsense"])
		expect(await errorOf(await enter(wrong))).toEqual([400, "code_invalid"]);

	const late = await codeOf();
	await server.db.update(loginLinks).set({ expiresAt: past });
	expect((await enter(late)).status).toBe(400);

	const unused = await codeOf();
	await page("DELETE", "/devices");
	expect((await enter(unused)).status).toBe(400);
	expect((await other("GET", "/me")).status).toBe(401);
	expect((await server.browser()("POST", "/sign-in-code")).status).toBe(401);
});

test("a code from a launcher's panel ends with that launcher", async () => {
	const page = await server.signUp("opener");
	const launcher = await server.connect(page);
	const { url } = (await (await launcher("POST", "/panel-link")).json()) as {
		url: string;
	};
	const opened = server.browser();
	await opened("POST", "/login", { token: url.split("#")[1] });
	const { code } = (await (await opened("POST", "/sign-in-code")).json()) as {
		code: string;
	};
	const other = server.browser();
	expect((await other("POST", "/login/code", { code })).status).toBe(204);
	await launcher("DELETE", "/device");
	expect((await other("GET", "/me")).status).toBe(401);
	expect((await page("GET", "/me")).status).toBe(200);
});

test("signing out ends the session", async () => {
	const page = await server.signUp("leaver");
	expect((await page("POST", "/logout")).status).toBe(204);
	expect((await page("GET", "/me")).status).toBe(401);
});

test("the cookie is out of reach, and other sites change nothing", async () => {
	const response = await server.browser()("POST", "/invite", {
		token: await createInvite(server.db),
		username: "cookie",
	});
	const cookie = response.headers.get("Set-Cookie") ?? "";
	expect(cookie).toMatch(/^__Host-session=/);
	for (const flag of ["HttpOnly", "Secure", "SameSite=Lax"])
		expect(cookie).toContain(flag);

	const page = await server.signUp("victim");
	const evil = { Origin: "https://evil.test" };
	expect(
		await errorOf(await page("DELETE", "/devices", undefined, evil)),
	).toEqual([403, "wrong_origin"]);
	expect(
		(await page("POST", "/logout", undefined, { Origin: "" })).status,
	).toBe(403);
});

test("only the owner manages people", async () => {
	const page = await server.signUp("curious");
	const id = await idOf("boss");
	for (const [method, path] of [
		["GET", "/admin/users"],
		["DELETE", `/admin/users/${id}`],
		["POST", `/admin/users/${id}/login-link`],
		["GET", "/admin/invites"],
	] as const)
		expect(await errorOf(await page(method, path))).toEqual([
			403,
			"owner_only",
		]);
	expect((await page("POST", "/admin/invites", {})).status).toBe(403);
});

test("someone suspended is out everywhere until let back in", async () => {
	const page = await server.signUp("paused");
	const launcher = await server.connect(page);
	const id = await idOf("paused");
	await boss("PATCH", `/admin/users/${id}`, { status: "suspended" });
	expect((await page("GET", "/me")).status).toBe(401);
	expect((await launcher("GET", "/me")).status).toBe(401);
	const token = await createLoginLink(server.db, id);
	expect(await errorOf(await page("POST", "/login", { token }))).toEqual([
		403,
		"suspended",
	]);
	await boss("PATCH", `/admin/users/${id}`, { status: "active" });
	expect((await launcher("GET", "/me")).status).toBe(200);
});

test("the owner's account can't be suspended or deleted", async () => {
	const id = await idOf("boss");
	expect(
		(await boss("PATCH", `/admin/users/${id}`, { status: "suspended" })).status,
	).toBe(404);
	expect((await boss("DELETE", `/admin/users/${id}`)).status).toBe(404);
	expect(
		await errorOf(await boss("DELETE", "/me", { username: "boss" })),
	).toEqual([403, "owner_stays"]);
});

test("deleting an account takes its files along", async () => {
	const page = await server.signUp("goner");
	await server.upload(await server.connect(page), Buffer.from("saves"));
	const id = await idOf("goner");
	const mine = async () =>
		(await keysOf(server.storage)).filter((key) => key.includes(id));
	expect(await mine()).toHaveLength(1);
	expect(
		await errorOf(await page("DELETE", "/me", { username: "other" })),
	).toEqual([400, "username_mismatch"]);
	expect((await page("DELETE", "/me", { username: "goner" })).status).toBe(204);
	expect(await mine()).toEqual([]);
	expect((await page("GET", "/me")).status).toBe(401);
});
