import type { Registration } from "../shared/schemas.ts";
import { type Brand, readBrand } from "./brand.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db/index.ts";
import { openProviders, type Provider } from "./oauth.ts";
import type { Limits } from "./services/settings.ts";
import type { Storage } from "./storage/index.ts";

/** What the routes work with. */
export interface Context {
	db: Db;
	storage: Storage;
	/** The address people open, without a slash at its end */
	origin: string;
	/** What the panel calls itself, and its look */
	name: string;
	brand: Brand;
	privacyUrl: string | null;
	termsUrl: string | null;
	/** The links of the only launcher that may connect; null: any may */
	scheme: string | null;
	limits: Limits;
	/** How many accounts one address can make in a day; 0 is no limit */
	accountsPerAddress: number;
	/** After how many months an account nobody uses is deleted; null: never */
	inactiveMonths: number | null;
	/** Who can make an account, unless the owner set it in the panel */
	registration: Registration;
	/** The ways to sign in besides links and codes */
	signIn: { passwords: boolean; providers: Provider[] };
}

export const contextOf = (
	config: Config,
	db: Db,
	storage: Storage,
): Context => ({
	db,
	storage,
	origin: config.PUBLIC_URL.origin,
	name: config.CLOUD_NAME,
	brand: readBrand(config.BRAND_DIR),
	privacyUrl: config.PRIVACY_URL,
	termsUrl: config.TERMS_URL,
	scheme: config.LAUNCHER_SCHEME ?? null,
	limits: {
		quota: config.QUOTA_MB,
		maxBackup: config.MAX_BACKUP_MB,
		keep: config.KEEP_BACKUPS,
		total: config.TOTAL_MB,
		accounts: config.MAX_ACCOUNTS,
	},
	accountsPerAddress: config.ACCOUNTS_PER_ADDRESS,
	inactiveMonths: config.INACTIVE_MONTHS,
	registration: config.REGISTRATION,
	signIn: {
		passwords: config.PASSWORDS,
		providers: openProviders(config),
	},
});

/* Links have their token after the #, which browsers don't send: it is in no log. */

export const inviteUrl = (origin: string, token: string) =>
	`${origin}/invite#${token}`;

export const loginUrl = (origin: string, token: string) =>
	`${origin}/login#${token}`;
