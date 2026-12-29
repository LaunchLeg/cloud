import { createHash, randomUUID } from "node:crypto";
import { Readable, Transform } from "node:stream";
import type { Config } from "../config.ts";
import { readS3Config } from "../config.ts";

/** What a file has to be. */
export interface Expected {
	size: number;
	/** Hex */
	sha256: string;
}

export interface StoredFile {
	key: string;
	modified: Date;
}

/**
 * Where files are kept. Another kind of storage is another one of these; keys
 * are made by the server, from ids alone.
 */
export interface Storage {
	/**
	 * Keeps a file under `key` only when all of it came as expected: rejects
	 * with WrongFile when it did not, and leaves nothing behind.
	 */
	put(key: string, body: Readable, expected: Expected): Promise<void>;
	/** Rejects with MissingFile when there is none. */
	get(key: string): Promise<Readable>;
	/** Fine when there is none. */
	delete(key: string): Promise<void>;
	list(prefix: string): AsyncIterable<StoredFile>;
	readonly kind: Config["STORAGE"];
	/** Of the disk it is on, where there is one */
	space?(): Promise<{ freeBytes: number; totalBytes: number }>;
}

export class WrongFile extends Error {}
export class MissingFile extends Error {}

/** Lets a file through and fails at its end, or once it is too long, when it isn't the expected one. */
export const verify = ({ size, sha256 }: Expected) => {
	const hash = createHash("sha256");
	let length = 0;
	return new Transform({
		transform(chunk: Buffer, _encoding, done) {
			length += chunk.length;
			if (length > size) return done(new WrongFile("too long"));
			hash.update(chunk);
			done(null, chunk);
		},
		flush(done) {
			const whole = length === size && hash.digest("hex") === sha256;
			done(whole ? null : new WrongFile("not the expected file"));
		},
	});
};

export const openStorage = async (
	kind: Config["STORAGE"],
	dataDir: string,
	env = process.env,
): Promise<Storage> => {
	if (kind === "local") {
		const { localStorage } = await import("./local.ts");
		return localStorage(dataDir);
	}
	// Loaded only when used: the S3 client is large
	const { s3Storage } = await import("./s3.ts");
	return s3Storage(readS3Config(env));
};

/** Writes, reads and deletes a small file, to find a wrong setting at the start. */
export const checkStorage = async (storage: Storage) => {
	const text = Buffer.from(randomUUID());
	const key = `check/${randomUUID()}`;
	await storage.put(key, Readable.from([text]), {
		size: text.length,
		sha256: createHash("sha256").update(text).digest("hex"),
	});
	const read = Buffer.concat(await (await storage.get(key)).toArray());
	await storage.delete(key);
	if (!read.equals(text)) throw new Error("The storage changed a file.");
};

/** Copies files whole or not at all, checking each. Ones there already are written again. */
export const copyFiles = async (
	from: Storage,
	to: Storage,
	files: (Expected & { key: string })[],
) => {
	for (const file of files)
		await to.put(file.key, await from.get(file.key), file);
};
