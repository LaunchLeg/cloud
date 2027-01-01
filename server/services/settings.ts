import type { LimitChange, Registration } from "../../shared/schemas.ts";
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

/** Who can make an account now. Open needs a provider, which may be gone since. */
export const readRegistration = async (
	db: Db,
	{
		registration,
		signIn,
	}: {
		registration: Registration;
		signIn: { providers: readonly unknown[] };
	},
): Promise<Registration> => {
	if (!signIn.providers.length) return "invite";
	const [row] = await db
		.select({ registration: settings.registration })
		.from(settings);
	return row?.registration ?? registration;
};

/** Null: what the environment says. */
export const saveRegistration = async (
	db: Db,
	registration: Registration | null,
) => {
	await db
		.insert(settings)
		.values({ id: ROW, registration })
		.onConflictDoUpdate({ target: settings.id, set: { registration } });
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
