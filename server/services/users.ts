import {
	and,
	asc,
	desc,
	eq,
	gt,
	inArray,
	lt,
	type SQL,
	sql,
} from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { backups, devices, invites, loginLinks, users } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import type { Storage } from "../storage/index.ts";
import { fileKey } from "./backups.ts";
import {
	after,
	CODE_LIFE,
	hashToken,
	LINK_LIFE,
	newSignInCode,
	newToken,
} from "./tokens.ts";

export type User = typeof users.$inferSelect;

/** What others may see of someone. */
export const profileOf = ({ id, username, displayName }: User) => ({
	id,
	username,
	displayName,
});

export const isTaken = (err: unknown): boolean => {
	const { code, cause } = err as { code?: string; cause?: unknown };
	return code === "23505" || (cause !== undefined && isTaken(cause));
};

const nameTaken = (err: unknown) => {
	throw isTaken(err) ? new ApiError(409, "username_taken") : err;
};

/* Invitations */

export const createInvite = async (
	db: Db,
	{
		role = "member",
		note,
		quotaBytes = null,
		life = LINK_LIFE,
	}: {
		role?: User["role"];
		note?: string;
		quotaBytes?: number | null;
		life?: number;
	} = {},
) => {
	const token = newToken();
	await db.insert(invites).values({
		tokenHash: hashToken(token),
		role,
		note: note || null,
		quotaBytes,
		expiresAt: after(life),
	});
	return token;
};

export const listInvites = (db: Db) =>
	db
		.select({
			id: invites.id,
			note: invites.note,
			quotaBytes: invites.quotaBytes,
			createdAt: invites.createdAt,
			expiresAt: invites.expiresAt,
		})
		.from(invites)
		.where(and(eq(invites.role, "member"), gt(invites.expiresAt, new Date())))
		.orderBy(desc(invites.createdAt));

export const deleteInvite = async (db: Db, id: string) => {
	await db
		.delete(invites)
		.where(and(eq(invites.id, id), eq(invites.role, "member")));
};

/** Makes the account; the invitation stays when the name can't be had. */
export const acceptInvite = (
	db: Db,
	token: string,
	name: { username: string; displayName: string | null },
): Promise<User> =>
	db.transaction(async (tx) => {
		const [invite] = await tx
			.delete(invites)
			.where(
				and(
					eq(invites.tokenHash, hashToken(token)),
					gt(invites.expiresAt, new Date()),
				),
			)
			.returning();
		if (!invite) throw new ApiError(410, "link_expired");
		const [user] = await tx
			.insert(users)
			.values({ ...name, role: invite.role, quotaBytes: invite.quotaBytes })
			.returning()
			.catch(nameTaken);
		return user as User;
	});

export type NewMember = Pick<User, "username" | "displayName" | "quotaBytes">;

export const addMember = async (db: Db, values: NewMember) => {
	const [user] = await db
		.insert(users)
		.values({ ...values, role: "member" })
		.returning()
		.catch(nameTaken);
	return user as User;
};

/** A new link for the owner's account; undefined once there is an owner. */
export const ownerInvite = async (db: Db) => {
	const [owner] = await db
		.select({ id: users.id })
		.from(users)
		.where(eq(users.role, "owner"));
	if (owner) return undefined;
	await db.delete(invites).where(eq(invites.role, "owner"));
	return createInvite(db, { role: "owner" });
};

/* Signing in */

/** `deviceId`: the launcher that asked for it. */
export const createLoginLink = async (
	db: Db,
	userId: string,
	{
		life = LINK_LIFE,
		deviceId,
		token = newToken(),
	}: { life?: number; deviceId?: string | null; token?: string } = {},
) => {
	await db.insert(loginLinks).values({
		tokenHash: hashToken(token),
		userId,
		deviceId,
		expiresAt: after(life),
	});
	return token;
};

/** For another computer of theirs: a sign-in link short enough to type. */
export const createSignInCode = (
	db: Db,
	userId: string,
	deviceId: string | null,
) =>
	createLoginLink(db, userId, {
		life: CODE_LIFE,
		deviceId,
		token: newSignInCode(),
	});

const redeem = async (db: Db, token: string) => {
	const [link] = await db
		.delete(loginLinks)
		.where(
			and(
				eq(loginLinks.tokenHash, hashToken(token)),
				gt(loginLinks.expiresAt, new Date()),
			),
		)
		.returning();
	return link;
};

export const redeemLoginLink = async (db: Db, token: string) => {
	const link = await redeem(db, token);
	if (!link) throw new ApiError(410, "link_expired");
	return link;
};

export const redeemSignInCode = async (db: Db, code: string) => {
	const link = await redeem(db, code);
	if (!link) throw new ApiError(400, "code_invalid");
	return link;
};

/* Accounts */

export const findUser = async (db: Db, username: string) => {
	const [user] = await db
		.select()
		.from(users)
		.where(eq(users.username, username.trim().replace(/^@/, "").toLowerCase()));
	return user;
};

export const renameUser = async (
	db: Db,
	userId: string,
	name: { username: string; displayName: string | null },
) => {
	const [user] = await db
		.update(users)
		.set(name)
		.where(eq(users.id, userId))
		.returning()
		.catch(nameTaken);
	return user as User;
};

const withUsage = (db: Db) =>
	db
		.select({
			id: users.id,
			username: users.username,
			displayName: users.displayName,
			role: users.role,
			status: users.status,
			quotaBytes: users.quotaBytes,
			createdAt: users.createdAt,
			usedBytes:
				sql<number>`coalesce(sum(${backups.size}) filter (where ${backups.state} <> 'deleted'), 0)`.mapWith(
					Number,
				),
			launchers:
				sql<number>`(select count(*) from ${devices} where ${devices.userId} = ${users.id})`.mapWith(
					Number,
				),
			// Of their launchers; null without one
			lastSeenAt:
				sql<Date | null>`(select max(${devices.lastSeenAt}) from ${devices} where ${devices.userId} = ${users.id})`.mapWith(
					devices.lastSeenAt,
				),
		})
		.from(users)
		.leftJoin(backups, eq(backups.userId, users.id))
		.groupBy(users.id)
		.orderBy(asc(users.createdAt))
		.$dynamic();

export const countUsers = async (db: Db) => db.$count(users);

/** Everyone, with what they use. */
export const listUsers = async (db: Db) => withUsage(db);

export const readUser = async (db: Db, id: string) => {
	const [user] = await withUsage(db).where(eq(users.id, id));
	if (!user) throw new ApiError(404, "not_found");
	return user;
};

const member = (id: string) => and(eq(users.id, id), eq(users.role, "member"));

/** Only members are suspended: the owner can't lock themselves out. */
export const changeUser = async (
	db: Db,
	id: string,
	change: Partial<
		Pick<User, "status" | "quotaBytes" | "username" | "displayName">
	>,
) => {
	const [user] = await db
		.update(users)
		.set(change)
		.where(change.status ? member(id) : eq(users.id, id))
		.returning({ id: users.id })
		.catch(nameTaken);
	if (!user) throw new ApiError(404, "not_found");
};

/**
 * The account and all it has. A file left over is found by the clean-up.
 * `only` has to hold at that very moment.
 */
export const deleteMember = async (
	db: Db,
	storage: Storage,
	id: string,
	only?: SQL,
) => {
	const files = await db.transaction(async (tx) => {
		const kept = await tx
			.select({ id: backups.id, userId: backups.userId })
			.from(backups)
			.where(
				and(
					eq(backups.userId, id),
					inArray(backups.state, ["pending", "ready"]),
				),
			);
		const [user] = await tx
			.delete(users)
			.where(and(member(id), only))
			.returning({ id: users.id });
		if (!user) throw new ApiError(404, "not_found");
		return kept;
	});
	for (const file of files)
		await storage
			.delete(fileKey(file))
			.catch((err) => console.error("Deleting a file failed:", err));
};

/**
 * Deletes the accounts nobody used for that many months; how many there were.
 * Never the owner's, nor a suspended one: with it gone, its person could make
 * another.
 */
export const deleteInactive = async (
	db: Db,
	storage: Storage,
	months: number,
) => {
	const since = new Date();
	since.setMonth(since.getMonth() - months);
	const unused = and(
		eq(users.role, "member"),
		eq(users.status, "active"),
		lt(users.lastSeenAt, since),
	);
	const found = await db.select({ id: users.id }).from(users).where(unused);
	let deleted = 0;
	for (const { id } of found)
		try {
			// They may have come back since the list was made
			await deleteMember(db, storage, id, unused);
			deleted++;
		} catch (err) {
			if (!(err instanceof ApiError)) throw err;
		}
	return deleted;
};
