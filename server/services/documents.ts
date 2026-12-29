import { and, desc, eq, inArray } from "drizzle-orm";
import {
	changesTo,
	libraryOf,
	type Names,
	restored,
} from "../../shared/library.ts";
import type { Db } from "../db/index.ts";
import { backups, devices, documents } from "../db/schema.ts";
import { ApiError } from "../errors.ts";

import { DAY } from "./tokens.ts";

// Every game played makes a revision, so the last ones alone may be of one
// evening: the last of each day stays for a while too
const KEPT_REVISIONS = 10;
const KEPT_DAYS = 14;

const cleanDocuments = async (db: Db, userId: string) => {
	const all = await db
		.select({ revision: documents.revision, createdAt: documents.createdAt })
		.from(documents)
		.where(eq(documents.userId, userId))
		.orderBy(desc(documents.revision));
	const days = new Set<string>();
	const old = all.filter(({ createdAt }, index) => {
		const day = createdAt.toISOString().slice(0, 10);
		const last = !days.has(day);
		days.add(day);
		const recent = createdAt.getTime() > Date.now() - KEPT_DAYS * DAY;
		return index >= KEPT_REVISIONS && !(last && recent);
	});
	if (old.length)
		await db.delete(documents).where(
			and(
				eq(documents.userId, userId),
				inArray(
					documents.revision,
					old.map(({ revision }) => revision),
				),
			),
		);
};

export const readDocument = async (db: Db, userId: string) => {
	const [newest] = await db
		.select({ revision: documents.revision, data: documents.data })
		.from(documents)
		.where(eq(documents.userId, userId))
		.orderBy(desc(documents.revision))
		.limit(1);
	return newest ?? { revision: 0, data: null };
};

/**
 * Saves over `revision`, the newest one the launcher knows (0: none). Of two
 * at once, the row's key lets one in; the other has to merge and try again.
 */
export const saveDocument = async (
	db: Db,
	/** Without an id: in the panel */
	device: { id: string | null; userId: string },
	revision: number,
	data: unknown,
	restoredFrom?: Date,
) => {
	const newest = await readDocument(db, device.userId);
	if (newest.revision !== revision) throw new ApiError(412, "data_changed");
	const next = revision + 1;
	const [saved] = await db
		.insert(documents)
		.values({
			userId: device.userId,
			revision: next,
			data,
			deviceId: device.id,
			restoredFrom,
		})
		.onConflictDoNothing()
		.returning({ revision: documents.revision });
	if (!saved) throw new ApiError(412, "data_changed");
	await cleanDocuments(db, device.userId);
	return next;
};

/* In the panel */

const namesOf = async (db: Db, userId: string): Promise<Names> => {
	const found = await db
		.selectDistinct({ id: backups.appId, name: backups.appName })
		.from(backups)
		.where(eq(backups.userId, userId));
	return new Map(found.map(({ id, name }) => [id, name]));
};

const readRevision = async (db: Db, userId: string, revision: number) => {
	const [found] = await db
		.select()
		.from(documents)
		.where(and(eq(documents.userId, userId), eq(documents.revision, revision)));
	if (!found) throw new ApiError(404, "not_found");
	return found;
};

/** What is synced now, and the versions to go back to, newest first. */
export const readLibrary = async (db: Db, userId: string) => {
	const { data } = await readDocument(db, userId);
	const versions = await db
		.select({
			revision: documents.revision,
			createdAt: documents.createdAt,
			restoredFrom: documents.restoredFrom,
			device: devices.name,
		})
		.from(documents)
		.leftJoin(devices, eq(devices.id, documents.deviceId))
		.where(eq(documents.userId, userId))
		.orderBy(desc(documents.revision));
	return {
		library: data ? libraryOf(data, await namesOf(db, userId)) : null,
		versions,
	};
};

/** What going back to a version would change. */
export const compareRevision = async (
	db: Db,
	userId: string,
	revision: number,
) => {
	const then = await readRevision(db, userId, revision);
	const now = await readDocument(db, userId);
	return changesTo(then.data, now.data, await namesOf(db, userId));
};

/**
 * Makes an earlier version the newest one, over `newest`, which the launchers
 * then take in like any other change.
 */
export const restoreRevision = async (
	db: Db,
	userId: string,
	revision: number,
	newest: number,
) => {
	const then = await readRevision(db, userId, revision);
	const now = await readDocument(db, userId);
	await saveDocument(
		db,
		{ id: null, userId },
		newest,
		restored(then.data, now.data),
		then.createdAt,
	);
};
