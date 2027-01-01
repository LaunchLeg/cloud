/**
 * Prints what CHANGELOG.md says of the version in package.json, for its release
 * notes. Fails when it says nothing, so no release goes out without them.
 *
 *   node scripts/changelog.mjs
 */
import { readFileSync } from "node:fs";

/** @param {string} file */
const read = (file) =>
	readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const { version } = JSON.parse(read("package.json"));
const section = read("CHANGELOG.md")
	.replace(/\r\n/g, "\n")
	.split(/^## /m)
	.slice(1)
	.find((part) => part.split("\n", 1)[0].trim() === version);
// GitHub would break a paragraph or a list item where the file wraps it
const text = section
	?.slice(version.length)
	.replace(/(?<!\n)\n *(?=\*\*|[^\s*#-])/g, " ")
	.trim();

if (!text) {
	console.error(
		`CHANGELOG.md has nothing under "## ${version}". Write what changed first.`,
	);
	process.exit(1);
}
console.log(text);
