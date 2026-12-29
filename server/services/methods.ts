import { and, asc, eq, ne } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import {
	identities,
	loginLinks,
	passwords,
	sessions,
	users,
} from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import type { Identity } from "../oauth.ts";
import { limited } from "./attempts.ts";
import { hashPassword, isPassword } from "./passwords.ts";
import { findUser, isTaken, type User } from "./users.ts";

/* The ways someone signs in by themselves: a password, accounts elsewhere. */

type Session = typeof sessions.$inferSelect;

/** What the server offers now. */
export interface Offered {
	passwords: boolean;
	providers: readonly { id: string }[];
}

const hashOf = async (db: Db, userId: string) => {
	const [found] = await db
		.select({ hash: passwords.hash })
		.from(passwords)
		.where(eq(passwords.userId, userId));
	return found?.hash;
};

/** Whose username and password these are. */
export const checkPassword = async (
	db: Db,
	username: string,
	password: string,
	address?: string,
): Promise<User> => {
	const user = await findUser(db, username);
	const right = await limited(
		db,
		{ username: user?.username ?? username, address },
		async () => isPassword(password, user && (await hashOf(db, user.id))),
	);
	if (!user || !right) throw new ApiError(401, "password_wrong");
	return user;
};

const FRESH = 10 * 60_000;

/**
 * Someone who just signed in, say with a link after forgetting the password,
 * needn't know it. A launcher opens the panel at any time, so that doesn't count.
 */
const isFresh = ({ deviceId, createdAt }: Session) =>
	!deviceId && createdAt.getTime() > Date.now() - FRESH;

export const readMethods = async (db: Db, userId: string, session: Session) => {
	const hasPassword = (await hashOf(db, userId)) !== undefined;
	return {
		password: hasPassword,
		/** Whether a change of the password needs the current one */
		askCurrent: hasPassword && !isFresh(session),
		identities: await db
			.select({
				provider: identities.provider,
				name: identities.name,
				createdAt: identities.createdAt,
			})
			.from(identities)
			.where(eq(identities.userId, userId))
			.orderBy(asc(identities.createdAt)),
	};
};

interface Change {
	user: User;
	session: Session;
	current?: string;
	address?: string;
}

const confirm = async (db: Db, { user, session, current, address }: Change) => {
	const { askCurrent } = await readMethods(db, user.id, session);
	if (!askCurrent) return;
	if (!current) throw new ApiError(400, "password_needed");
	// Not 401: they stay signed in
	await checkPassword(db, user.username, current, address).catch((err) => {
		throw err instanceof ApiError && err.code === "password_wrong"
			? new ApiError(400, "current_wrong")
			: err;
	});
};

/** Other browsers are signed out: someone else may know the old one. */
export const setPassword = async (db: Db, change: Change, password: string) => {
	await confirm(db, change);
	const { user, session } = change;
	const hash = await hashPassword(password);
	await db.transaction(async (tx) => {
		await tx
			.insert(passwords)
			.values({ userId: user.id, hash })
			.onConflictDoUpdate({
				target: passwords.userId,
				set: { hash, changedAt: new Date() },
			});
		await tx.delete(loginLinks).where(eq(loginLinks.userId, user.id));
		await tx
			.delete(sessions)
			.where(and(eq(sessions.userId, user.id), ne(sessions.id, session.id)));
	});
};

/** Takes one away, `password` or a provider's id, but never the last that works. */
const remove = (db: Db, userId: string, method: string, offered: Offered) =>
	db.transaction(async (tx) => {
		// Two at once would each see the other
		await tx.select().from(users).where(eq(users.id, userId)).for("update");
		const linked = await tx
			.select({ provider: identities.provider })
			.from(identities)
			.where(eq(identities.userId, userId));
		const secret = await tx
			.select({ userId: passwords.userId })
			.from(passwords)
			.where(eq(passwords.userId, userId));
		const working = [
			...(offered.passwords && secret.length ? ["password"] : []),
			...linked
				.map(({ provider }) => provider)
				.filter((id) => offered.providers.some((one) => one.id === id)),
		];
		if (working.length === 1 && working[0] === method)
			throw new ApiError(409, "last_method");
		if (method === "password")
			await tx.delete(passwords).where(eq(passwords.userId, userId));
		else
			await tx
				.delete(identities)
				.where(
					and(eq(identities.userId, userId), eq(identities.provider, method)),
				);
	});

export const removePassword = async (
	db: Db,
	change: Change,
	offered: Offered,
) => {
	await confirm(db, change);
	await remove(db, change.user.id, "password", offered);
};

export const unlinkIdentity = async (
	db: Db,
	userId: string,
	provider: string,
	offered: Offered,
) => {
	// A password goes with removePassword, which asks for it
	if (provider === "password") throw new ApiError(404, "not_found");
	await remove(db, userId, provider, offered);
};

export const linkIdentity = async (
	db: Db,
	userId: string,
	provider: string,
	{ subject, name }: Identity,
) => {
	await db
		.insert(identities)
		.values({ userId, provider, subject, name })
		.catch((err) => {
			throw isTaken(err) ? new ApiError(409, "identity_taken") : err;
		});
};

/** Whose account it is linked to; nobody's makes no account. */
export const findIdentity = async (
	db: Db,
	provider: string,
	{ subject, name }: Identity,
) => {
	const [found] = await db
		.update(identities)
		.set({ name })
		.where(
			and(eq(identities.provider, provider), eq(identities.subject, subject)),
		)
		.returning({ userId: identities.userId });
	if (!found) throw new ApiError(404, "identity_unknown");
	return found.userId;
};
