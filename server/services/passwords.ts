import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/*
 * scrypt with 32 MB and three passes, as OWASP advises. A hash says what it
 * was made with, so the cost can grow later.
 */

const COST = { N: 2 ** 15, r: 8, p: 3 };
const LENGTH = 32;

const derive = (password: string, salt: Buffer, cost: typeof COST) =>
	new Promise<Buffer>((resolve, reject) =>
		scrypt(
			// The same letters typed on another system may be other bytes
			password.normalize("NFKC"),
			salt,
			LENGTH,
			{ ...cost, maxmem: 256 * cost.N * cost.r },
			(err, key) => (err ? reject(err) : resolve(key)),
		),
	);

export const hashPassword = async (password: string) => {
	const salt = randomBytes(16);
	const key = await derive(password, salt, COST);
	return [
		"scrypt",
		COST.N,
		COST.r,
		COST.p,
		salt.toString("base64url"),
		key.toString("base64url"),
	].join("$");
};

const NOBODY = await hashPassword(randomBytes(32).toString("base64url"));

/** Without a hash it takes as long, so the answer doesn't tell who has one. */
export const isPassword = async (password: string, hash: string = NOBODY) => {
	const [, N, r, p, salt = "", key = ""] = hash.split("$");
	const cost = { N: Number(N), r: Number(r), p: Number(p) };
	const made = await derive(password, Buffer.from(salt, "base64url"), cost);
	const right = timingSafeEqual(made, Buffer.from(key, "base64url"));
	return right && hash !== NOBODY;
};
