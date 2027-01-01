import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import {
	MAX_BACKUP_MB,
	registrationSchema,
	schemeSchema,
} from "../shared/schemas.ts";

const MB = 1024 * 1024;

const megabytes = (fallback: number) =>
	z.coerce
		.number()
		.positive()
		.default(fallback)
		.transform((mb) => Math.round(mb * MB));

/** Without a value there is no limit. */
const atMost = z.coerce.number().int().positive().optional();

const isLocal = ({ hostname }: URL) =>
	hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

const page = z
	.url({ protocol: /^https?$/ })
	.transform((url) => new URL(url).href)
	.nullable()
	.default(null);

const SIGN_IN = ["DISCORD", "GOOGLE", "GITHUB", "OIDC"] as const;

const settings = z.object({
	PUBLIC_URL: z
		.url({ protocol: /^https?$/ })
		.transform((url) => new URL(url))
		.refine(
			(url) => url.protocol === "https:" || isLocal(url),
			"must be https:// (http:// only for localhost)",
		)
		.refine(
			(url) => url.pathname === "/" && !url.search && !url.hash,
			"must be an address of its own, without a path",
		),
	// The name and look of the panel, for a launcher of another brand
	CLOUD_NAME: z.string().trim().max(60).default("LaunchLeg Cloud"),
	BRAND_DIR: z.string().optional(),
	// What people agree to when they make an account
	PRIVACY_URL: page,
	TERMS_URL: page,
	// Without it every launcher can connect
	LAUNCHER_SCHEME: schemeSchema.optional(),
	DATABASE_URL: z.string().optional(),
	DATA_DIR: z
		.string()
		.default("./data")
		.transform((dir) => resolve(dir)),
	PORT: z.coerce.number().int().min(1).max(65535).default(8080),
	QUOTA_MB: megabytes(5120),
	MAX_BACKUP_MB: megabytes(1024).refine(
		(bytes) => bytes <= MAX_BACKUP_MB * MB,
		`must be ${MAX_BACKUP_MB} at most`,
	),
	KEEP_BACKUPS: z.coerce.number().int().positive().default(10),
	TOTAL_MB: atMost.transform((mb) => (mb ? mb * MB : null)),
	MAX_ACCOUNTS: atMost.transform((count) => count ?? null),
	// 0: no limit
	ACCOUNTS_PER_ADDRESS: z.coerce.number().int().nonnegative().default(5),
	// Fewer would delete people who only took a break
	INACTIVE_MONTHS: z.coerce
		.number()
		.int()
		.min(3)
		.max(120)
		.nullable()
		.default(null),
	// The owner can change it in the panel
	REGISTRATION: registrationSchema.default("invite"),
	STORAGE: z.enum(["local", "s3"]).default("local"),
	PASSWORDS: z.stringbool().default(false),
	DISCORD_CLIENT_ID: z.string().optional(),
	DISCORD_CLIENT_SECRET: z.string().optional(),
	GOOGLE_CLIENT_ID: z.string().optional(),
	GOOGLE_CLIENT_SECRET: z.string().optional(),
	GITHUB_CLIENT_ID: z.string().optional(),
	GITHUB_CLIENT_SECRET: z.string().optional(),
	OIDC_CLIENT_ID: z.string().optional(),
	OIDC_CLIENT_SECRET: z.string().optional(),
	// Exactly as the provider calls itself
	OIDC_ISSUER: z
		.url({ protocol: /^https?$/ })
		.refine(
			(url) => url.startsWith("https:") || isLocal(new URL(url)),
			"must be https:// (http:// only for localhost)",
		)
		.optional(),
	OIDC_NAME: z.string().max(40).default("Single sign-on"),
});

// One without the other would leave the button out without a word
const base = settings.superRefine((config, context) => {
	const need = (name: keyof typeof config, other: keyof typeof config) => {
		if (config[other] && !config[name])
			context.addIssue({
				code: "custom",
				path: [name],
				message: `is needed with ${other}`,
			});
	};
	for (const name of SIGN_IN) {
		need(`${name}_CLIENT_ID`, `${name}_CLIENT_SECRET`);
		need(`${name}_CLIENT_SECRET`, `${name}_CLIENT_ID`);
	}
	need("OIDC_ISSUER", "OIDC_CLIENT_ID");
	need("OIDC_CLIENT_ID", "OIDC_ISSUER");
	// A forgotten password can't be replaced without the owner, so it isn't
	// enough for people they don't know
	if (
		config.REGISTRATION === "open" &&
		!SIGN_IN.some((name) => config[`${name}_CLIENT_ID`])
	)
		context.addIssue({
			code: "custom",
			path: ["REGISTRATION"],
			message: `open needs a way to sign in with an account elsewhere: ${SIGN_IN.join(", ")}`,
		});
	if (config.REGISTRATION === "open" && !config.PRIVACY_URL)
		context.addIssue({
			code: "custom",
			path: ["PRIVACY_URL"],
			message: "is needed with REGISTRATION=open",
		});
});

const s3 = z.object({
	S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
	S3_REGION: z.string().default("us-east-1"),
	S3_BUCKET: z.string(),
	S3_ACCESS_KEY_ID: z.string(),
	S3_SECRET_ACCESS_KEY: z.string(),
	S3_PREFIX: z
		.string()
		.default("")
		.transform((prefix) => prefix.replace(/^\/+|\/+$/g, ""))
		.transform((prefix) => (prefix ? `${prefix}/` : "")),
	S3_FORCE_PATH_STYLE: z.stringbool().default(false),
});

type Env = Record<string, string | undefined>;
export type Config = z.infer<typeof base>;
export type S3Config = z.infer<typeof s3>;

/** An empty value is none; NAME_FILE names a file with the value, as Docker's secrets are. */
const withFiles = (env: Env): Env => {
	const values: Env = {};
	for (const name of [
		...Object.keys(settings.shape),
		...Object.keys(s3.shape),
	]) {
		const file = env[`${name}_FILE`];
		values[name] =
			(file ? readFileSync(file, "utf8").trim() : env[name]) || undefined;
	}
	return values;
};

// Names the settings, never their values: some are secret
const check = <T>(schema: z.ZodType<T>, env: Env): T => {
	const parsed = schema.safeParse(withFiles(env));
	if (parsed.success) return parsed.data;
	const problems = parsed.error.issues.map(
		({ path, message }) => `  ${path.join(".")}: ${message}`,
	);
	throw new Error(`The configuration is not valid:\n${problems.join("\n")}`);
};

export const readConfig = (env: Env = process.env) => check(base, env);
export const readS3Config = (env: Env = process.env) => check(s3, env);
