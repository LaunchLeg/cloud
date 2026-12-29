import { createHash, randomBytes } from "node:crypto";

/*
 * Links, sessions, launchers and codes are all 256 random bits, and only
 * their SHA-256 is kept: the database lets nobody in.
 */

export const newToken = () => randomBytes(32).toString("base64url");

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
export const SESSION_LIFE = 30 * DAY;

export const after = (ms: number) => new Date(Date.now() + ms);
