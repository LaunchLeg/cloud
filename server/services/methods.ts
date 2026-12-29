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
import { DAY } from "./tokens.ts";
import {
	acceptInvite,
	addMember,
	findUser,
	isTaken,
	type NewMember,
	type User,
} from "./users.ts";

/* The ways someone signs in by themselves: a password, accounts elsewhere. */

type Session = typeof sessions.$inferSelect;

/** What the server offers now. */
export interface Offered {
	passwords: boolean;
	providers: readonly { id: string }[];
}

const passwordOf = async (db: Db, userId: string) => {
	const [found] = await db
		.select()
		.from(passwords)
		.where(eq(passwords.userId, userId));
	return found;
};

/** A temporary password that nobody used stops working. */
const TEMPORARY_LIFE = 7 * DAY;

/** Whose username and password these are. */
export const checkPassword = async (
	db: Db,
	username: string,
	password: string,
	address?: string,
): Promise<User> => {
	const user = await findUser(db, username);
	const kept = user && (await passwordOf(db, user.id));
	const right = await limited(
		db,
		{ username: user?.username ?? username, address },
		() => isPassword(password, kept?.hash),
	);
	if (!user || !right) throw new ApiError(401, "password_wrong");
	if (kept?.temporary && kept.changedAt.getTime() < Date.now() - TEMPORARY_LIFE)
		throw new ApiError(403, "password_expired");
	return user;
};

export const listMethods = async (db: Db, userId: string) => {
	const password = await passwordOf(db, userId);
	return {
		password: password !== undefined,
		temporary: password?.temporary ?? false,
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

const FRESH = 10 * 60_000;

/**
 * Someone who just signed in, say with a link after forgetting the password,
 * needn't know it. A launcher opens the panel at any time, so that doesn't count.
 */
const isFresh = ({ deviceId, createdAt }: Session) =>
	!deviceId && createdAt.getTime() > Date.now() - FRESH;

export const readMethods = async (db: Db, userId: string, session: Session) => {
	const methods = await listMethods(db, userId);
	return {
		...methods,
		/** Whether a change of the password needs the current one */
		askCurrent: methods.password && !isFresh(session),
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

const keepPassword = async (
	db: Db,
	userId: string,
	hash: string,
	temporary = false,
) => {
	const values = { hash, temporary, changedAt: new Date() };
	await db
		.insert(passwords)
		.values({ userId, ...values })
		.onConflictDoUpdate({ target: passwords.userId, set: values });
};

export interface GivenPassword {
	password: string;
	/** They have to choose their own when they sign in with it */
	temporary: boolean;
}

/** The owner gives a member a password; browsers that knew the old one are out. */
export const givePassword = async (
	db: Db,
	userId: string,
	{ password, temporary }: GivenPassword,
) => {
	const hash = await hashPassword(password);
	await db.transaction(async (tx) => {
		const [member] = await tx
			.select({ id: users.id })
			.from(users)
			.where(and(eq(users.id, userId), eq(users.role, "member")))
			.for("update");
		if (!member) throw new ApiError(404, "not_found");
		await keepPassword(tx, userId, hash, temporary);
		await tx.delete(sessions).where(eq(sessions.userId, userId));
	});
};

/** An account the owner makes for someone, whole or not at all. */
export const createMember = async (
	db: Db,
	values: NewMember,
	given?: GivenPassword,
) => {
	const hash = given && (await hashPassword(given.password));
	return db.transaction(async (tx) => {
		const user = await addMember(tx, values);
		if (hash) await keepPassword(tx, user.id, hash, given.temporary);
		return user;
	});
};

/** Uses an invitation, with a password if they chose one. */
export const joinWithInvite = async (
	db: Db,
	token: string,
	name: Pick<NewMember, "username" | "displayName">,
	password?: string,
) => {
	const hash = password && (await hashPassword(password));
	return db.transaction(async (tx) => {
		const user = await acceptInvite(tx, token, name);
		if (hash) await keepPassword(tx, user.id, hash);
		return user;
	});
};

/** Other browsers are signed out: someone else may know the old one. */
export const setPassword = async (db: Db, change: Change, password: string) => {
	await confirm(db, change);
	const { user, session } = change;
	const old = await passwordOf(db, user.id);
	if (old?.temporary && (await isPassword(password, old.hash)))
		throw new ApiError(400, "password_same");
	const hash = await hashPassword(password);
	await db.transaction(async (tx) => {
		await keepPassword(tx, user.id, hash);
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
