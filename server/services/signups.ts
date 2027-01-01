import { and, eq, gt } from "drizzle-orm";
import { usernameSchema } from "../../shared/schemas.ts";
import { type Db, oneAtATime } from "../db/index.ts";
import { signups } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import type { Identity } from "../oauth.ts";
import { countAccount } from "./attempts.ts";
import { linkIdentity } from "./methods.ts";
import { after, hashToken, newToken, SIGNUP_LIFE } from "./tokens.ts";
import { addMember, countUsers, type NewMember } from "./users.ts";

/*
 * Making an account without an invitation: someone comes back from a provider
 * that no account here is linked to, and chooses a username. Until then there
 * is no account, only who they are there.
 */

export const startSignup = async (
	db: Db,
	provider: string,
	{ subject, name }: Identity,
) => {
	const token = newToken();
	await db.insert(signups).values({
		tokenHash: hashToken(token),
		provider,
		subject,
		name,
		expiresAt: after(SIGNUP_LIFE),
	});
	return token;
};

const isWaiting = (token: string) =>
	and(
		eq(signups.tokenHash, hashToken(token)),
		gt(signups.expiresAt, new Date()),
	);

/** Their name there as a username here; empty when it can't be one. */
const usernameFrom = (name: string) => {
	const plain = name
		.normalize("NFD")
		.toLowerCase()
		.replace(/\s+/g, "-")
		.replace(/[^a-z0-9_-]/g, "")
		.slice(0, 20);
	return usernameSchema.safeParse(plain).data ?? "";
};

export const readSignup = async (db: Db, token: string) => {
	const [found] = await db.select().from(signups).where(isWaiting(token));
	return (
		found && {
			provider: found.provider,
			name: found.name,
			username: usernameFrom(found.name),
		}
	);
};

export const cancelSignup = async (db: Db, token: string) => {
	await db.delete(signups).where(eq(signups.tokenHash, hashToken(token)));
};

/** Whether there are as many accounts as strangers can fill. */
export const isFull = async (db: Db, accounts: number | null) =>
	accounts !== null && (await countUsers(db)) >= accounts;

interface SignupLimits {
	accounts: number | null;
	address?: string;
	perAddress: number;
}

/** The account and its way to sign in, both or neither; they can choose again when the name is taken. */
export const finishSignup = (
	db: Db,
	token: string,
	name: Pick<NewMember, "username" | "displayName">,
	{ accounts, address, perAddress }: SignupLimits,
) =>
	db.transaction(async (tx) => {
		const [signup] = await tx
			.delete(signups)
			.where(isWaiting(token))
			.returning();
		if (!signup) throw new ApiError(410, "signup_expired");
		if (accounts !== null) await oneAtATime(tx, "accounts");
		if (await isFull(tx, accounts)) throw new ApiError(403, "accounts_full");
		if (address && perAddress) await countAccount(tx, address, perAddress);
		const user = await addMember(tx, { ...name, quotaBytes: null });
		await linkIdentity(tx, user.id, signup.provider, signup);
		return user;
	});
