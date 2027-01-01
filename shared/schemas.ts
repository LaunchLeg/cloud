import { z } from "zod";

/* What the server takes, checked the same way on both sides. */

// Control characters never belong in a name or an id
const noControls = (value: string) => !/\p{Cc}/u.test(value);
const line = (max: number) =>
	z.string().trim().max(max).refine(noControls, "control characters");

/** Names nobody can take: they read as the service itself. */
const RESERVED = new Set([
	"admin",
	"administrator",
	"anonymous",
	"api",
	"cloud",
	"deleted",
	"everyone",
	"guest",
	"help",
	"launcher",
	"launchleg",
	"me",
	"mod",
	"moderator",
	"null",
	"official",
	"owner",
	"root",
	"security",
	"server",
	"staff",
	"support",
	"system",
	"undefined",
]);

export const usernameSchema = z
	.string()
	.trim()
	.toLowerCase()
	.regex(/^[a-z0-9_-]{3,20}$/, "username_invalid")
	.refine((name) => !RESERVED.has(name), "username_reserved");

export const displayNameSchema = line(40).transform((name) => name || null);

export const tokenSchema = z.string().min(20).max(200);

/** Length is what makes one hard to guess, so nothing else is asked for. */
export const newPasswordSchema = z.string().min(10, "password_short").max(200);

/** One the owner gives someone. */
export const givenPasswordSchema = z.object({
	password: newPasswordSchema,
	temporary: z.boolean(),
});

/** How long an invitation may wait. */
export const INVITE_DAYS = [1, 7, 30] as const;

/** A code typed by hand; letters that look like digits are read as them. */
export const signInCodeSchema = z
	.string()
	.max(40)
	.transform((code) =>
		code
			.toUpperCase()
			.replace(/[\s-]/g, "")
			.replaceAll("O", "0")
			.replace(/[IL]/g, "1"),
	)
	.pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{10}$/, "code_invalid"));

export const quotaMbSchema = z.int().positive().max(100_000_000);

/** S3 takes at most 5 GB at once */
export const MAX_BACKUP_MB = 5000;

/** The server's limits; null is its default. */
export const limitsSchema = z.object({
	quotaMb: quotaMbSchema.nullable(),
	maxBackupMb: z.int().positive().max(MAX_BACKUP_MB).nullable(),
	keep: z.int().positive().max(1000).nullable(),
	totalMb: z.int().positive().max(1_000_000_000).nullable(),
	accounts: z.int().positive().max(1_000_000).nullable(),
});
export type LimitChange = z.infer<typeof limitsSchema>;

/** Who can make an account: those the owner invites, or anyone. */
export const REGISTRATIONS = ["invite", "open"] as const;
export const registrationSchema = z.enum(REGISTRATIONS);
export type Registration = z.infer<typeof registrationSchema>;

/** What a launcher may do. A new feature is a new scope, asked for anew. */
export const SCOPES = ["profile", "data", "saves"] as const;
export const scopeSchema = z.enum(SCOPES);
export type Scope = z.infer<typeof scopeSchema>;

// Schemes that open or run something other than a launcher
const FOREIGN_SCHEMES = new Set([
	"about",
	"blob",
	"chrome",
	"data",
	"file",
	"ftp",
	"http",
	"https",
	"javascript",
	"mailto",
	"ms-settings",
	"sms",
	"steam",
	"tel",
	"vbscript",
	"view-source",
	"ws",
	"wss",
]);

/** What the links that open a launcher start with. */
export const schemeSchema = z
	.string()
	.toLowerCase()
	.regex(/^[a-z][a-z0-9+.-]{1,60}$/)
	.refine((scheme) => !FOREIGN_SCHEMES.has(scheme));

const base64url = (length: number) =>
	z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${length}}$`));

/** What a launcher opens the connect page with. */
export const connectSchema = z.object({
	name: line(80).pipe(z.string().min(1)),
	// PKCE: the SHA-256 of a secret only the launcher has
	challenge: base64url(43),
	state: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
	scheme: schemeSchema,
	scopes: z.array(scopeSchema).min(1).max(SCOPES.length),
});
export type ConnectRequest = z.infer<typeof connectSchema>;

export const exchangeSchema = z.object({
	code: tokenSchema,
	verifier: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
});

/** The launcher's data (its src/schema/launcherData.ts); the rest is its own. */
export const documentSchema = z.looseObject({
	format: z.literal("launcher-data"),
	version: z.int().positive(),
});

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const millis = z.int().nonnegative();
const id = line(200).pipe(z.string().min(1));

export const backupSchema = z.object({
	registryUrl: z
		.url({ protocol: /^https?$/ })
		.max(2048)
		.nullish(),
	appId: id,
	appName: id,
	instanceId: id,
	// A plain file name: it ends up on other computers
	file: z.string().regex(/^[0-9A-Za-z][0-9A-Za-z ()_-]{0,100}\.zip$/),
	size: z.int().positive(),
	sha256: hash,
	digest: hash,
	reason: line(40),
	files: z.int().nonnegative(),
	madeAt: millis,
	savedAt: millis.nullish(),
	computerId: z.string().regex(/^[0-9a-f]{32}$/),
	computerName: line(200),
	name: line(200).default(""),
	locked: z.boolean().default(false),
});
export type NewBackup = z.infer<typeof backupSchema>;
