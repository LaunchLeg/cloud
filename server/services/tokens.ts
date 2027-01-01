import { createHash, randomBytes } from "node:crypto";

/*
 * Links, sessions, launchers and their codes are all 256 random bits, and only
 * their SHA-256 is kept: the database lets nobody in. Only the code someone
 * types to sign in is shorter.
 */

export const newToken = () => randomBytes(32).toString("base64url");

// No I, L, O or U: they are mistaken for others
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 50 random bits: too many to guess in the minutes a code lasts. */
export const newSignInCode = () =>
	Array.from(randomBytes(10), (byte) => LETTERS[byte % 32]).join("");

export const hashToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");

/** PKCE's S256 */
export const challengeOf = (verifier: string) =>
	createHash("sha256").update(verifier).digest("base64url");

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const LINK_LIFE = DAY;
export const PANEL_LINK_LIFE = 2 * MINUTE;
export const CODE_LIFE = 5 * MINUTE;
export const SIGNUP_LIFE = 30 * MINUTE;
export const SESSION_LIFE = 30 * DAY;

export const after = (ms: number) => new Date(Date.now() + ms);
