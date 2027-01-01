import { sql } from "drizzle-orm";
import {
	bigint,
	boolean,
	index,
	integer,
	json,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

/*
 * Everything points at a user by id, never by name, and nothing about how
 * someone signs in is kept with the user: another way to sign in is a table
 * of its own.
 */

const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();

export const users = pgTable(
	"users",
	{
		id: uuid().primaryKey().defaultRandom(),
		// Lower case, see shared/names.ts
		username: text().notNull().unique(),
		displayName: text("display_name"),
		role: text({ enum: ["owner", "member"] }).notNull(),
		status: text({ enum: ["active", "suspended"] })
			.notNull()
			.default("active"),
		// Null: the server's default
		quotaBytes: bigint("quota_bytes", { mode: "number" }),
		createdAt: createdAt(),
		// In the panel or with a launcher, to about a day
		lastSeenAt: at("last_seen_at").notNull().defaultNow(),
	},
	(t) => [
		// One owner, even when two owner links are used at once
		uniqueIndex("users_one_owner").on(t.role).where(sql`${t.role} = 'owner'`),
	],
);

const userId = () =>
	uuid("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" });

/** Links that make an account; deleted once used. */
export const invites = pgTable("invites", {
	id: uuid().primaryKey().defaultRandom(),
	tokenHash: text("token_hash").notNull().unique(),
	role: text({ enum: ["owner", "member"] }).notNull(),
	// What the owner wrote to tell them apart
	note: text(),
	// For the account it makes; null is the server's default
	quotaBytes: bigint("quota_bytes", { mode: "number" }),
	createdAt: createdAt(),
	expiresAt: at("expires_at").notNull(),
});

/** A connected launcher. */
export const devices = pgTable(
	"devices",
	{
		id: uuid().primaryKey().defaultRandom(),
		userId: userId(),
		name: text().notNull(),
		tokenHash: text("token_hash").notNull().unique(),
		scopes: text().array().notNull(),
		createdAt: createdAt(),
		lastSeenAt: at("last_seen_at").notNull().defaultNow(),
	},
	(t) => [index("devices_user").on(t.userId)],
);

// Of the launcher that opened the panel: disconnecting it signs out what it opened
const openedBy = () =>
	uuid("device_id").references(() => devices.id, { onDelete: "cascade" });

/** Links that sign someone in; deleted once used. */
export const loginLinks = pgTable("login_links", {
	id: uuid().primaryKey().defaultRandom(),
	tokenHash: text("token_hash").notNull().unique(),
	userId: userId(),
	deviceId: openedBy(),
	expiresAt: at("expires_at").notNull(),
});

/** For those who chose one. */
export const passwords = pgTable("passwords", {
	userId: userId().primaryKey(),
	hash: text().notNull(),
	// Chosen by the owner, to be replaced at the first sign-in
	temporary: boolean().notNull().default(false),
	changedAt: at("changed_at").notNull().defaultNow(),
});

/** Accounts elsewhere that sign someone in. */
export const identities = pgTable(
	"identities",
	{
		id: uuid().primaryKey().defaultRandom(),
		userId: userId(),
		// See oauth.ts
		provider: text().notNull(),
		subject: text().notNull(),
		name: text().notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex("identities_subject").on(t.provider, t.subject),
		uniqueIndex("identities_user").on(t.userId, t.provider),
	],
);

/** People from elsewhere who have yet to choose a username; deleted once they did. */
export const signups = pgTable("signups", {
	id: uuid().primaryKey().defaultRandom(),
	tokenHash: text("token_hash").notNull().unique(),
	provider: text().notNull(),
	subject: text().notNull(),
	name: text().notNull(),
	expiresAt: at("expires_at").notNull(),
});

/** The owner's own settings, in one row; null is the environment's. */
export const settings = pgTable("settings", {
	id: integer().primaryKey(),
	quotaBytes: bigint("quota_bytes", { mode: "number" }),
	maxBackupBytes: bigint("max_backup_bytes", { mode: "number" }),
	keepBackups: integer("keep_backups"),
	totalBytes: bigint("total_bytes", { mode: "number" }),
	maxAccounts: integer("max_accounts"),
	registration: text({ enum: ["invite", "open"] }),
});

/** Passwords tried lately, by username and by address. */
export const attempts = pgTable("attempts", {
	key: text().primaryKey(),
	count: integer().notNull(),
	resetAt: at("reset_at").notNull(),
});

/** A browser signed in to the panel. */
export const sessions = pgTable(
	"sessions",
	{
		id: uuid().primaryKey().defaultRandom(),
		tokenHash: text("token_hash").notNull().unique(),
		userId: userId(),
		deviceId: openedBy(),
		createdAt: createdAt(),
		expiresAt: at("expires_at").notNull(),
	},
	(t) => [index("sessions_user").on(t.userId)],
);

/** What a launcher trades for its token; deleted once used. */
export const connectCodes = pgTable("connect_codes", {
	id: uuid().primaryKey().defaultRandom(),
	codeHash: text("code_hash").notNull().unique(),
	userId: userId(),
	challenge: text().notNull(),
	deviceName: text("device_name").notNull(),
	scopes: text().array().notNull(),
	expiresAt: at("expires_at").notNull(),
});

/** The launcher's data, a row per change; the newest revision counts. */
export const documents = pgTable(
	"documents",
	{
		userId: userId(),
		revision: integer().notNull(),
		// Not jsonb, which refuses some strings JSON allows
		data: json().notNull(),
		deviceId: uuid("device_id").references(() => devices.id, {
			onDelete: "set null",
		}),
		// When the version it brought back was made, for one from the panel
		restoredFrom: timestamp("restored_from", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.revision] })],
);

/** Backups of saves. The files are in the storage, see services/backups.ts. */
export const backups = pgTable(
	"backups",
	{
		id: uuid().primaryKey().defaultRandom(),
		userId: userId(),
		deviceId: uuid("device_id").references(() => devices.id, {
			onDelete: "set null",
		}),
		// An app's id is only unique within its registry
		registryUrl: text("registry_url"),
		appId: text("app_id").notNull(),
		appName: text("app_name").notNull(),
		instanceId: text("instance_id").notNull(),
		// The launcher's name for the file
		file: text().notNull(),
		size: bigint({ mode: "number" }).notNull(),
		sha256: text().notNull(),
		// Of the saves in it: two backups of the same ones have the same
		digest: text().notNull(),
		reason: text().notNull(),
		files: integer().notNull(),
		// Milliseconds since 1970, as the launcher has them
		madeAt: bigint("made_at", { mode: "number" }).notNull(),
		savedAt: bigint("saved_at", { mode: "number" }),
		computerId: text("computer_id").notNull(),
		computerName: text("computer_name").notNull(),
		name: text().notNull().default(""),
		locked: boolean().notNull().default(false),
		// Pending until its whole file came. Deleted ones stay a while, so that
		// the launcher that has the file doesn't send it again.
		state: text({ enum: ["pending", "ready", "deleted"] })
			.notNull()
			.default("pending"),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex("backups_file").on(t.userId, t.appId, t.sha256),
		index("backups_app").on(t.userId, t.appId, t.madeAt),
	],
);
