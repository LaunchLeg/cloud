import type { LimitChange } from "../../shared/schemas.ts";
import type { Db } from "../db/index.ts";
import { settings } from "../db/schema.ts";
import type { BackupLimits } from "./backups.ts";

/*
 * What the owner set in the panel. The environment has the defaults, which
 * count again once a setting is cleared.
 */

const ROW = 1;

export const readSettings = async (db: Db) => {
	const [row] = await db.select().from(settings);
	return {
		quota: row?.quotaBytes ?? null,
		maxBackup: row?.maxBackupBytes ?? null,
		keep: row?.keepBackups ?? null,
	};
};

/** The limits that count now. */
export const readLimits = async (
	db: Db,
	defaults: BackupLimits,
): Promise<BackupLimits> => {
	const own = await readSettings(db);
	return {
		quota: own.quota ?? defaults.quota,
		maxBackup: own.maxBackup ?? defaults.maxBackup,
		keep: own.keep ?? defaults.keep,
	};
};

const MB = 1024 * 1024;
const inBytes = (mb: number | null) => mb && mb * MB;

export const saveSettings = async (
	db: Db,
	{ quotaMb, maxBackupMb, keep }: LimitChange,
) => {
	const values = {
		quotaBytes: inBytes(quotaMb),
		maxBackupBytes: inBytes(maxBackupMb),
		keepBackups: keep,
	};
	await db
		.insert(settings)
		.values({ id: ROW, ...values })
		.onConflictDoUpdate({ target: settings.id, set: values });
};
