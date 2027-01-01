import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../server/app.ts";
import { OWN_LOOK, readBrand } from "../server/brand.ts";
import { startServer } from "./server.ts";

const PAGE = `<html><head><title>LaunchLeg Cloud</title>
<link rel="icon" href="/logo.svg" /></head><body></body></html>`;

let dir: string;
let brand: string;
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), "cloud-brand-"));
	brand = join(dir, "brand");
	mkdirSync(join(brand, "files"), { recursive: true });
	writeFileSync(join(dir, "index.html"), PAGE);
	writeFileSync(join(dir, "secret.txt"), "secret");
	writeFileSync(join(brand, "theme.css"), ":root{--color-canvas:#123}");
	writeFileSync(join(brand, "logo.png"), "png");
	writeFileSync(join(brand, "files", "font.woff2"), "font");
	server = await startServer({}, [], "invite", {
		name: "Acme </title> & Co",
		brand: readBrand(brand),
	});
});
afterAll(async () => {
	await server.close();
	rmSync(dir, { recursive: true });
});

test("the panel has the brand's name, theme and logo from the first moment", async () => {
	const app = createApp(server.context, dir);
	const response = await app.request("/connect?a=b");
	expect(response.headers.get("Content-Type")).toContain("text/html");
	expect(response.headers.get("Cache-Control")).toBe("no-cache");
	const html = await response.text();
	expect(html).toContain("<title>Acme &#60;/title&#62; &#38; Co</title>");
	const [, theme] = /stylesheet" href="([^"]+)/.exec(html) ?? [];
	const [, logo] = /icon" href="([^"]+)/.exec(html) ?? [];
	const css = await app.request(theme as string);
	expect(css.headers.get("Content-Type")).toContain("text/css");
	expect(await css.text()).toContain("--color-canvas");
	expect(await (await app.request(logo as string)).text()).toBe("png");
	expect(await (await server.browser()("GET", "/site")).json()).toMatchObject({
		name: "Acme </title> & Co",
		logo,
	});
	expect((await app.request("/brand/files/font.woff2")).status).toBe(200);
});

test("nothing outside the folder is served", async () => {
	const app = createApp(server.context, dir);
	for (const path of [
		"/brand/../secret.txt",
		"/brand/..%2fsecret.txt",
		"/brand/%2e%2e/secret.txt",
		"/brand/..%5csecret.txt",
		"/brand/missing.css",
	])
		expect(await (await app.request(path)).text(), path).not.toContain(
			"secret",
		);
	expect((await app.request("/brand/missing.css")).status).toBe(404);
});

test("without a folder it looks like LaunchLeg", () => {
	expect(readBrand()).toEqual(OWN_LOOK);
	expect(readBrand(join(dir, "nowhere"))).toEqual(OWN_LOOK);
});
