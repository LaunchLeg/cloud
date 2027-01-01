import { afterAll, beforeAll, expect, test } from "vitest";
import { readConfig } from "../server/config.ts";
import { connectCodes } from "../server/db/schema.ts";
import { ORIGIN, startServer } from "./server.ts";

let server: Awaited<ReturnType<typeof startServer>>;
let page: Awaited<ReturnType<typeof server.owner>>;
beforeAll(async () => {
	server = await startServer();
	page = await server.owner();
});
afterAll(() => server.close());

const allow = async () =>
	(await (await page("POST", "/connect", server.request)).json()) as {
		code: string;
		redirect: string;
	};
const exchange = (code: string, verifier = server.verifier) =>
	server.app.request("/api/v1/connect/token", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ code, verifier }),
	});

test("says what it is to anyone", async () => {
	const response = await server.app.request("/api/v1/info");
	expect(await response.json()).toEqual({
		service: "launchleg-cloud",
		api: 1,
		scheme: null,
		features: ["data", "saves"],
	});
});

test("goes back to the launcher with a code that works once", async () => {
	const { code, redirect } = await allow();
	expect(redirect).toBe(
		`launchleg://cloud/connect?code=${code}&state=${server.request.state}`,
	);
	expect((await exchange(code)).status).toBe(200);
	expect((await exchange(code)).status).toBe(400);
});

test("a code is no use without the launcher's secret, or late", async () => {
	const stolen = await allow();
	expect((await exchange(stolen.code, "x".repeat(43))).status).toBe(400);
	expect((await exchange(stolen.code)).status).toBe(400);

	const late = await allow();
	await server.db
		.update(connectCodes)
		.set({ expiresAt: new Date(Date.now() - 1000) });
	expect((await exchange(late.code)).status).toBe(400);
});

test("goes back to launchers only", async () => {
	const status = async (scheme: string) =>
		(await page("POST", "/connect", { ...server.request, scheme })).status;
	for (const scheme of [
		"http",
		"HTTPS",
		"javascript",
		"data",
		"file",
		"java script",
		"x://evil.test/",
	])
		expect(await status(scheme), scheme).toBe(400);
	expect(await status("acme-dev")).toBe(200);
});

test("has to be signed in to connect", async () => {
	const response = await server.browser()("POST", "/connect", server.request);
	expect(response.status).toBe(401);
});

test("a launcher does only what it was allowed", async () => {
	const launcher = await server.connect(page, { scopes: ["profile"] });
	expect((await launcher("GET", "/me")).status).toBe(200);
	for (const path of ["/data", "/backups"]) {
		const response = await launcher("GET", path);
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: "scope_missing" });
	}
});

test("disconnecting ends the launcher and the panel it opened", async () => {
	const launcher = await server.connect(page, { name: "Laptop" });
	const { url } = (await (await launcher("POST", "/panel-link")).json()) as {
		url: string;
	};
	const opened = server.browser();
	await opened("POST", "/login", { token: url.split("#")[1] });
	const devices = (await (await opened("GET", "/devices")).json()) as {
		id: string;
		name: string;
	}[];
	const laptop = devices.find(({ name }) => name === "Laptop");
	await page("DELETE", `/devices/${laptop?.id}`);
	expect((await launcher("GET", "/me")).status).toBe(401);
	expect((await opened("GET", "/me")).status).toBe(401);
	expect((await page("GET", "/me")).status).toBe(200);
});

test("disconnecting all leaves this browser only", async () => {
	const launcher = await server.connect(page);
	const { url } = (await (await launcher("POST", "/panel-link")).json()) as {
		url: string;
	};
	const opened = server.browser();
	await opened("POST", "/login", { token: url.split("#")[1] });
	// From the one a launcher opened: it stays although the launcher goes
	expect((await opened("DELETE", "/devices")).status).toBe(204);
	expect((await opened("GET", "/me")).status).toBe(200);
	expect((await page("GET", "/me")).status).toBe(401);
	expect((await launcher("GET", "/me")).status).toBe(401);
	page = opened;
});

test("a launcher can disconnect itself, and has no use in the panel", async () => {
	const launcher = await server.connect(page);
	const other = await server.signUp("other");
	const [device] = (await (await page("GET", "/devices")).json()) as {
		id: string;
	}[];
	await other("DELETE", `/devices/${device?.id}`);
	expect((await launcher("GET", "/me")).status).toBe(200);
	expect((await launcher("DELETE", "/device")).status).toBe(204);
	expect((await launcher("GET", "/me")).status).toBe(401);
});

test("a server for one launcher takes no other", async () => {
	const own = await startServer({}, [], "invite", { scheme: "acme" });
	try {
		const info = await own.app.request("/api/v1/info");
		expect(await info.json()).toMatchObject({ scheme: "acme" });
		const page = await own.signUp("someone");
		const ask = (scheme: string) =>
			page("POST", "/connect", { ...own.request, scheme });
		const refused = await ask("launchleg");
		expect(refused.status).toBe(403);
		expect(await refused.json()).toEqual({ error: "other_launcher" });
		expect((await ask("acme")).status).toBe(200);
	} finally {
		await own.close();
	}
	const read = (LAUNCHER_SCHEME: string) =>
		readConfig({ PUBLIC_URL: ORIGIN, LAUNCHER_SCHEME }).LAUNCHER_SCHEME;
	expect(read("Acme")).toBe("acme");
	expect(() => read("javascript")).toThrow("LAUNCHER_SCHEME");
});
