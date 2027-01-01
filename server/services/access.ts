import { and, desc, eq, gt, lt } from "drizzle-orm";
import type { ConnectRequest, Scope } from "../../shared/schemas.ts";
import type { Db } from "../db/index.ts";
import {
	attempts,
	connectCodes,
	devices,
	loginLinks,
	passwords,
	sessions,
	signups,
	users,
} from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import {
	after,
	CODE_LIFE,
	challengeOf,
	DAY,
	hashToken,
	newToken,
	SESSION_LIFE,
} from "./tokens.ts";
import type { User } from "./users.ts";

/** Someone is using their account; see deleteInactive in users.ts. */
const seen = async (db: Db, { id, lastSeenAt }: User) => {
	if (lastSeenAt.getTime() < Date.now() - DAY)
		await db
			.update(users)
			.set({ lastSeenAt: new Date() })
			.where(eq(users.id, id));
};

/* Browsers */

/** The one place a session starts, however someone signed in. */
export const startSession = async (
	db: Db,
	userId: string,
	deviceId: string | null = null,
) => {
	const [user] = await db.select().from(users).where(eq(users.id, userId));
	if (user?.status !== "active") throw new ApiError(403, "suspended");
	await seen(db, user);
	const token = newToken();
	await db.insert(sessions).values({
		tokenHash: hashToken(token),
		userId,
		deviceId,
		expiresAt: after(SESSION_LIFE),
	});
	return token;
};

/** Whose session it is. `renewed`: it goes on for longer, and so may its cookie. */
export const readSession = async (db: Db, token: string) => {
	const [found] = await db
		.select({
			session: sessions,
			user: users,
			// Null: no password
			temporary: passwords.temporary,
		})
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.leftJoin(passwords, eq(passwords.userId, users.id))
		.where(
			and(
				eq(sessions.tokenHash, hashToken(token)),
				gt(sessions.expiresAt, new Date()),
				eq(users.status, "active"),
			),
		);
	if (!found) return undefined;
	await seen(db, found.user);
	const renewed =
		found.session.expiresAt.getTime() < Date.now() + SESSION_LIFE - DAY;
	if (renewed)
		await db
			.update(sessions)
			.set({ expiresAt: after(SESSION_LIFE) })
			.where(eq(sessions.id, found.session.id));
	return { ...found, renewed };
};

export const endSession = async (db: Db, id: string) => {
	await db.delete(sessions).where(eq(sessions.id, id));
};

/* Launchers */

/** A code for the launcher that has the secret behind `challenge`. */
export const allowDevice = async (
	db: Db,
	userId: string,
	{ name, challenge, scopes }: ConnectRequest,
) => {
	const code = newToken();
	await db.insert(connectCodes).values({
		codeHash: hashToken(code),
		userId,
		challenge,
		deviceName: name,
		scopes: [...new Set(scopes)],
		expiresAt: after(CODE_LIFE),
	});
	return code;
};

/** The launcher's token. A code works once, also when the secret is wrong. */
export const connectDevice = async (db: Db, code: string, verifier: string) => {
	const [allowed] = await db
		.delete(connectCodes)
		.where(
			and(
				eq(connectCodes.codeHash, hashToken(code)),
				gt(connectCodes.expiresAt, new Date()),
			),
		)
		.returning();
	if (allowed?.challenge !== challengeOf(verifier))
		throw new ApiError(400, "code_invalid");
	const token = newToken();
	const [device] = await db
		.insert(devices)
		.values({
			userId: allowed.userId,
			name: allowed.deviceName,
			tokenHash: hashToken(token),
			scopes: allowed.scopes,
		})
		.returning();
	return { token, scopes: (device?.scopes ?? []) as Scope[] };
};

const SEEN_EVERY = 5 * 60_000;

export const readDevice = async (db: Db, token: string) => {
	const [found] = await db
		.select({ device: devices, user: users })
		.from(devices)
		.innerJoin(users, eq(users.id, devices.userId))
		.where(
			and(eq(devices.tokenHash, hashToken(token)), eq(users.status, "active")),
		);
	if (!found) return undefined;
	await seen(db, found.user);
	if (found.device.lastSeenAt.getTime() < Date.now() - SEEN_EVERY)
		await db
			.update(devices)
			.set({ lastSeenAt: new Date() })
			.where(eq(devices.id, found.device.id));
	return found;
};

export const listDevices = (db: Db, userId: string) =>
	db
		.select({
			id: devices.id,
			name: devices.name,
			scopes: devices.scopes,
			createdAt: devices.createdAt,
			lastSeenAt: devices.lastSeenAt,
		})
		.from(devices)
		.where(eq(devices.userId, userId))
		.orderBy(desc(devices.lastSeenAt));

export const deleteDevice = async (
	db: Db,
	user: Pick<User, "id">,
	id: string,
) => {
	await db
		.delete(devices)
		.where(and(eq(devices.id, id), eq(devices.userId, user.id)));
};

/** Every launcher and every browser but `keepSession`, if there is one, and links and codes not used yet. */
export const disconnectAll = (db: Db, userId: string, keepSession?: string) =>
	db.transaction(async (tx) => {
		const [kept] = keepSession
			? await tx
					.select()
					.from(sessions)
					.where(and(eq(sessions.id, keepSession), eq(sessions.userId, userId)))
			: [];
		await tx.delete(connectCodes).where(eq(connectCodes.userId, userId));
		await tx.delete(loginLinks).where(eq(loginLinks.userId, userId));
		await tx.delete(devices).where(eq(devices.userId, userId));
		await tx.delete(sessions).where(eq(sessions.userId, userId));
		// Not to go with the launcher that opened it
		if (kept) await tx.insert(sessions).values({ ...kept, deviceId: null });
	});

export const forgetExpired = async (db: Db) => {
	const now = new Date();
	await db.delete(sessions).where(lt(sessions.expiresAt, now));
	await db.delete(loginLinks).where(lt(loginLinks.expiresAt, now));
	await db.delete(connectCodes).where(lt(connectCodes.expiresAt, now));
	await db.delete(signups).where(lt(signups.expiresAt, now));
	await db.delete(attempts).where(lt(attempts.resetAt, now));
};
