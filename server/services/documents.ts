import { and, desc, eq, lte } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { documents } from "../db/schema.ts";
import { ApiError } from "../errors.ts";

const KEPT_REVISIONS = 10;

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
	device: { id: string; userId: string },
	revision: number,
	data: unknown,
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
		})
		.onConflictDoNothing()
		.returning({ revision: documents.revision });
	if (!saved) throw new ApiError(412, "data_changed");
	await db
		.delete(documents)
		.where(
			and(
				eq(documents.userId, device.userId),
				lte(documents.revision, next - KEPT_REVISIONS),
			),
		);
	return next;
};
