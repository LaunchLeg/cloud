import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const DIR = new URL("../web/src/locales/", import.meta.url);

/** Each text by its key, with what it has to keep: its values and tags. */
const textsOf = (file: string) => {
	const found = new Map<string, string[]>();
	const walk = (value: object, path: string) => {
		for (const [key, inner] of Object.entries(value))
			if (typeof inner === "string")
				found.set(
					path + key,
					[...inner.matchAll(/\{\w+\}|<\/?\w+>/g)].map(([part]) => part).sort(),
				);
			else walk(inner, `${path}${key}.`);
	};
	walk(JSON.parse(readFileSync(new URL(file, DIR), "utf8")), "");
	return Object.fromEntries(found);
};

test("every language has every text, with the same values in it", () => {
	const files = readdirSync(DIR);
	expect(files).toContain("en.json");
	for (const file of files)
		expect(textsOf(file), file).toEqual(textsOf("en.json"));
});

test("every error the server gives has a text", () => {
	const { errors } = JSON.parse(
		readFileSync(new URL("en.json", DIR), "utf8"),
	) as { errors: Record<string, string> };
	const routes = ["panel", "admin", "oauth"].map((name) =>
		readFileSync(
			new URL(`../server/routes/${name}.ts`, import.meta.url),
			"utf8",
		),
	);
	// For launchers, or of pages that say it themselves
	const silent = new Set(["owner_only", "owner_stays"]);
	for (const [, code] of routes.join("").matchAll(/ApiError\(\d+, "(\w+)"/g))
		if (!silent.has(code as string))
			expect(errors, code).toHaveProperty(code as string);
});
