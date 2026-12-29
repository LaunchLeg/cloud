import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readConfig, readS3Config } from "../server/config.ts";
import {
	checkStorage,
	copyFiles,
	MissingFile,
	type Storage,
	WrongFile,
} from "../server/storage/index.ts";
import { localStorage } from "../server/storage/local.ts";
import { s3Storage } from "../server/storage/s3.ts";
import { keysOf, sha256 } from "./server.ts";

let dir: string;
beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "launchleg-storage-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

// With TEST_S3=1 and the S3_ settings of a bucket for tests
const s3 = () =>
	s3Storage(
		readS3Config({ ...process.env, S3_PREFIX: `test/${randomUUID()}` }),
	);
const kinds: [string, () => Promise<Storage> | Storage][] = [
	["local", () => localStorage(join(dir, randomUUID()))],
	...(process.env.TEST_S3 ? [["s3", s3] as [string, () => Storage]] : []),
];

const content = Buffer.alloc(300_000, "saves");
const expected = { size: content.length, sha256: sha256(content) };
const KEY = "saves/one/two.zip";
const chunks = (whole: Buffer) =>
	Readable.from([whole.subarray(0, 1000), whole.subarray(1000)]);
const read = async (storage: Storage, key = KEY) =>
	Buffer.concat(await (await storage.get(key)).toArray());

describe.each(kinds)("%s", (_kind, open) => {
	test("keeps, lists and deletes files", async () => {
		const storage = await open();
		await checkStorage(storage);
		expect(await keysOf(storage)).toEqual([]);
		await storage.put(KEY, chunks(content), expected);
		expect((await read(storage)).equals(content)).toBe(true);
		expect(await keysOf(storage)).toEqual([KEY]);
		await storage.delete(KEY);
		await storage.delete(KEY);
		await expect(storage.get(KEY)).rejects.toThrow(MissingFile);
	});

	test("leaves nothing of a wrong or stopped file", async () => {
		const storage = await open();
		const wrong = Buffer.from(content);
		wrong[5] = 0;
		await expect(storage.put(KEY, chunks(wrong), expected)).rejects.toThrow(
			WrongFile,
		);
		await expect(
			storage.put(KEY, chunks(content.subarray(1)), expected),
		).rejects.toThrow(WrongFile);
		const stopped = Readable.from(
			(async function* () {
				yield content.subarray(0, 1000);
				throw new Error("the connection was lost");
			})(),
		);
		await expect(storage.put(KEY, stopped, expected)).rejects.toThrow(
			"the connection was lost",
		);
		expect(await keysOf(storage)).toEqual([]);
	});

	test("files move to and from another", async () => {
		const here = await localStorage(join(dir, randomUUID()));
		const there = await open();
		const files = [{ key: KEY, ...expected }];
		await here.put(KEY, chunks(content), expected);
		await copyFiles(here, there, files);
		await here.delete(KEY);
		await copyFiles(there, here, files);
		expect((await read(here)).equals(content)).toBe(true);
	});
});

test("a local key stays in its folder", async () => {
	const storage = await localStorage(join(dir, randomUUID()));
	for (const key of ["../out.zip", "/etc/passwd", "a/../../b", "a\\b"])
		await expect(storage.get(key), key).rejects.toThrow("Bad key");
});

test("the configuration says what is wrong, not the values", () => {
	const url = "https://cloud.test";
	expect(readConfig({ PUBLIC_URL: url }).STORAGE).toBe("local");
	expect(() => readConfig({ PUBLIC_URL: "http://192.168.1.5" })).toThrow(
		"PUBLIC_URL",
	);
	expect(() => readConfig({ PUBLIC_URL: `${url}/cloud` })).toThrow("path");
	expect(() => readConfig({ PUBLIC_URL: url, REGISTRATION: "open" })).toThrow(
		"REGISTRATION",
	);
	let message = "";
	try {
		readS3Config({ S3_SECRET_ACCESS_KEY: "hush" });
	} catch (err) {
		message = (err as Error).message;
	}
	expect(message).toContain("S3_BUCKET");
	expect(message).not.toContain("hush");
});
