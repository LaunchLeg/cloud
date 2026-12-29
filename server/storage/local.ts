import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
	mkdir,
	open,
	opendir,
	rename,
	rm,
	stat,
	statfs,
} from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { MissingFile, type Storage, verify } from "./index.ts";

const isMissing = (err: unknown) =>
	(err as NodeJS.ErrnoException).code === "ENOENT";

/** Files in a folder. */
export const localStorage = async (dir: string): Promise<Storage> => {
	const files = join(dir, "files");
	const unfinished = join(dir, "unfinished");
	await mkdir(files, { recursive: true });
	await mkdir(unfinished, { recursive: true });

	const pathOf = (key: string) => {
		if (!/^[\w-]+(\/[\w-]+)*(\.zip)?$/.test(key)) throw new Error("Bad key");
		return join(files, key);
	};

	return {
		kind: "local",
		async space() {
			const { bavail, blocks, bsize } = await statfs(files);
			return { freeBytes: bavail * bsize, totalBytes: blocks * bsize };
		},
		async put(key, body, expected) {
			const path = pathOf(key);
			const temp = join(unfinished, randomUUID());
			try {
				await pipeline(
					body,
					verify(expected),
					createWriteStream(temp, { flags: "wx", mode: 0o600, flush: true }),
				);
				await mkdir(dirname(path), { recursive: true });
				await rename(temp, path);
			} catch (err) {
				await rm(temp, { force: true });
				throw err;
			}
		},
		async get(key) {
			try {
				// Opened here, so that a missing file is known before it is sent
				return (await open(pathOf(key))).createReadStream();
			} catch (err) {
				throw isMissing(err) ? new MissingFile(key) : err;
			}
		},
		async delete(key) {
			await rm(pathOf(key), { force: true });
		},
		async *list(prefix) {
			const entries = await opendir(files, { recursive: true });
			for await (const entry of entries) {
				if (!entry.isFile()) continue;
				const path = join(entry.parentPath, entry.name);
				const key = relative(files, path).split(sep).join("/");
				if (!key.startsWith(prefix)) continue;
				const found = await stat(path).catch(() => undefined);
				if (found) yield { key, modified: found.mtime };
			}
		},
	};
};
