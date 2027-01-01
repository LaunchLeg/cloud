import type { Readable } from "node:stream";
import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import type { NewBackup } from "../../shared/schemas.ts";
import { type Db, oneAtATime } from "../db/index.ts";
import { backups, users } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import { MissingFile, type Storage, WrongFile } from "../storage/index.ts";
import { DAY } from "./tokens.ts";

type Backup = typeof backups.$inferSelect;

const FILES = "saves/";

/** Made of ids alone, so nothing a launcher sends is part of a path. */
export const fileKey = ({ id, userId }: Pick<Backup, "id" | "userId">) =>
	`${FILES}${userId}/${id}.zip`;

export interface BackupLimits {
	quota: number;
	maxBackup: number;
	keep: number;
	/** For everyone together; null is no limit */
	total: number | null;
}

/** Of everyone without a `userId`. */
const usage = async (db: Db, userId?: string) => {
	const [row] = await db
		.select({
			used: sql<number>`coalesce(sum(${backups.size}), 0)`.mapWith(Number),
		})
		.from(backups)
		.where(
			and(
				userId === undefined ? undefined : eq(backups.userId, userId),
				ne(backups.state, "deleted"),
			),
		);
	return row?.used ?? 0;
};

export const storageOf = async (
	db: Db,
	user: { id: string; quotaBytes: number | null },
	limits: BackupLimits,
) => ({
	usedBytes: await usage(db, user.id),
	quotaBytes: user.quotaBytes ?? limits.quota,
});

export const listBackups = (db: Db, userId: string, appId?: string) =>
	db
		.select()
		.from(backups)
		.where(
			and(
				eq(backups.userId, userId),
				eq(backups.state, "ready"),
				appId === undefined ? undefined : eq(backups.appId, appId),
			),
		)
		.orderBy(desc(backups.madeAt));

/**
 * Takes room for a backup whose file comes next. One that is here already is
 * given back as it is: "ready", or "deleted" by its owner, which isn't sent
 * again. The user's row is locked, so two at once can't both take the last room.
 */
export const announceBackup = (
	db: Db,
	device: { id: string; userId: string },
	backup: NewBackup,
	limits: BackupLimits,
) =>
	db.transaction(async (tx) => {
		const [user] = await tx
			.select()
			.from(users)
			.where(eq(users.id, device.userId))
			.for("update");
		if (!user) throw new ApiError(401, "unauthorized");
		const [known] = await tx
			.select({ id: backups.id, state: backups.state })
			.from(backups)
			.where(
				and(
					eq(backups.userId, user.id),
					eq(backups.appId, backup.appId),
					eq(backups.sha256, backup.sha256),
				),
			);
		if (known) return known;
		if (backup.size > limits.maxBackup)
			throw new ApiError(413, "backup_too_large");
		const used = await usage(tx, user.id);
		if (used + backup.size > (user.quotaBytes ?? limits.quota))
			throw new ApiError(507, "quota_full");
		if (limits.total !== null) {
			await oneAtATime(tx, "space");
			if ((await usage(tx)) + backup.size > limits.total)
				throw new ApiError(507, "server_full");
		}
		const [added] = await tx
			.insert(backups)
			.values({ ...backup, userId: user.id, deviceId: device.id })
			.returning({ id: backups.id, state: backups.state });
		return added as Pick<Backup, "id" | "state">;
	});

const find = async (db: Db, userId: string, id: string) => {
	const [backup] = await db
		.select()
		.from(backups)
		.where(
			and(
				eq(backups.id, id),
				eq(backups.userId, userId),
				ne(backups.state, "deleted"),
			),
		);
	if (!backup) throw new ApiError(404, "not_found");
	return backup;
};

/** Deletes the instance's oldest backups past `keep`; locked ones stay and don't count. */
const prune = async (
	db: Db,
	storage: Storage,
	{ userId, appId, instanceId }: Backup,
	keep: number,
) => {
	const old = await db
		.select({ id: backups.id, userId: backups.userId })
		.from(backups)
		.where(
			and(
				eq(backups.userId, userId),
				eq(backups.appId, appId),
				eq(backups.instanceId, instanceId),
				eq(backups.state, "ready"),
				eq(backups.locked, false),
			),
		)
		.orderBy(desc(backups.madeAt))
		.offset(keep);
	for (const backup of old) await removeFile(db, storage, backup);
};

export const receiveBackup = async (
	db: Db,
	storage: Storage,
	userId: string,
	id: string,
	body: Readable,
	keep: number,
) => {
	const backup = await find(db, userId, id);
	if (backup.state === "ready") return;
	try {
		await storage.put(fileKey(backup), body, backup);
	} catch (err) {
		if (err instanceof WrongFile) throw new ApiError(400, "wrong_file");
		throw err;
	}
	const [ready] = await db
		.update(backups)
		.set({ state: "ready" })
		.where(and(eq(backups.id, id), eq(backups.state, "pending")))
		.returning();
	// Deleted, with the account maybe, while its file came
	if (!ready) {
		const [there] = await db
			.select({ state: backups.state })
			.from(backups)
			.where(eq(backups.id, id));
		if (there?.state !== "ready") await storage.delete(fileKey(backup));
		return;
	}
	await prune(db, storage, ready, keep);
};

export const openBackup = async (
	db: Db,
	storage: Storage,
	userId: string,
	id: string,
) => {
	const backup = await find(db, userId, id);
	if (backup.state !== "ready") throw new ApiError(404, "not_found");
	try {
		return { backup, body: await storage.get(fileKey(backup)) };
	} catch (err) {
		if (err instanceof MissingFile) throw new ApiError(404, "not_found");
		throw err;
	}
};

const removeFile = async (
	db: Db,
	storage: Storage,
	backup: Pick<Backup, "id" | "userId">,
) => {
	await db
		.update(backups)
		.set({ state: "deleted" })
		.where(eq(backups.id, backup.id));
	await storage.delete(fileKey(backup));
};

export const deleteBackup = async (
	db: Db,
	storage: Storage,
	userId: string,
	id: string,
) => removeFile(db, storage, await find(db, userId, id));

/** All of a game's, the locked ones too. */
export const deleteGame = async (
	db: Db,
	storage: Storage,
	userId: string,
	appId: string,
) => {
	for (const backup of await listBackups(db, userId, appId))
		await removeFile(db, storage, backup);
};

/** Everyone's. */
export const countBackups = async (db: Db) => {
	const [row] = await db
		.select({
			count: sql<number>`count(*)`.mapWith(Number),
			bytes: sql<number>`coalesce(sum(${backups.size}), 0)`.mapWith(Number),
		})
		.from(backups)
		.where(eq(backups.state, "ready"));
	return row ?? { count: 0, bytes: 0 };
};

/** A locked one is never deleted to make room for a newer one. */
export const lockBackup = async (
	db: Db,
	userId: string,
	id: string,
	locked: boolean,
) => {
	await find(db, userId, id);
	await db.update(backups).set({ locked }).where(eq(backups.id, id));
};

const DELETED_KEPT = 90 * DAY;

/** Uploads that never finished, old marks of deleted backups, and files no backup has. */
export const cleanBackups = async (
	db: Db,
	storage: Storage,
	now = Date.now(),
) => {
	const yesterday = new Date(now - DAY);
	await db
		.delete(backups)
		.where(and(eq(backups.state, "pending"), lt(backups.createdAt, yesterday)));
	await db
		.delete(backups)
		.where(
			and(
				eq(backups.state, "deleted"),
				lt(backups.createdAt, new Date(now - DELETED_KEPT)),
			),
		);

	const drop = async (keys: string[]) => {
		const ids = new Map(
			keys.flatMap((key) => {
				const id = /\/([0-9a-f-]{36})\.zip$/.exec(key)?.[1];
				return id ? [[id, key] as const] : [];
			}),
		);
		if (!ids.size) return;
		const kept = await db
			.select({ id: backups.id })
			.from(backups)
			.where(
				and(inArray(backups.id, [...ids.keys()]), ne(backups.state, "deleted")),
			);
		for (const { id } of kept) ids.delete(id);
		for (const key of ids.values()) await storage.delete(key);
	};
	let batch: string[] = [];
	for await (const { key, modified } of storage.list(FILES)) {
		if (modified >= yesterday) continue;
		batch.push(key);
		if (batch.length < 500) continue;
		await drop(batch);
		batch = [];
	}
	await drop(batch);
};
