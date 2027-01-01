import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { attempts } from "../db/schema.ts";
import { ApiError } from "../errors.ts";
import { after, DAY } from "./tokens.ts";

const WINDOW = 15 * 60_000;
const PER_USER = 10;
const PER_ADDRESS = 50;

/** Counts a try before it is made, so many at once don't get past the limit. */
const count = async (
	db: Db,
	key: string,
	max: number,
	{ window = WINDOW, error = "too_many_attempts" } = {},
) => {
	const over = sql`${attempts.resetAt} < now()`;
	const [row] = await db
		.insert(attempts)
		.values({ key, count: 1, resetAt: after(window) })
		.onConflictDoUpdate({
			target: attempts.key,
			set: {
				count: sql`case when ${over} then 1 else ${attempts.count} + 1 end`,
				resetAt: sql`case when ${over} then excluded.reset_at else ${attempts.resetAt} end`,
			},
		})
		.returning({ count: attempts.count });
	if ((row?.count ?? 0) > max) throw new ApiError(429, error);
};

/** An IPv6 network counts as one address: a home has a whole /64. */
export const networkOf = (given: string) => {
	const address = given.replace(/^::ffff:(?=\d+\.)/i, "");
	if (!address.includes(":")) return address;
	const [head = "", tail] = address.split("::");
	const groups = head ? head.split(":") : [];
	if (tail !== undefined) while (groups.length < 4) groups.push("0");
	return groups.slice(0, 4).join(":").toLowerCase();
};

/** Counts an account this address makes; in its transaction, so only made ones count. */
export const countAccount = (db: Db, address: string, max: number) =>
	count(db, `accounts:${networkOf(address)}`, max, {
		window: DAY,
		error: "too_many_accounts",
	});

/**
 * Runs a check of a password unless there were too many wrong ones, for this
 * username or from this address. `check` says whether it was right.
 */
export const limited = async (
	db: Db,
	{ username, address }: { username: string; address?: string },
	check: () => Promise<boolean>,
) => {
	const user = `user:${username}`;
	const from = address && `address:${networkOf(address)}`;
	if (from) await count(db, from, PER_ADDRESS);
	await count(db, user, PER_USER);
	if (!(await check())) return false;
	await db.delete(attempts).where(eq(attempts.key, user));
	if (from)
		await db
			.update(attempts)
			.set({ count: sql`greatest(${attempts.count} - 1, 0)` })
			.where(eq(attempts.key, from));
	return true;
};
