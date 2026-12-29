import type { Config } from "./config.ts";

/*
 * Signing in with an account from elsewhere: the authorization code flow with
 * PKCE. Who someone is comes from the provider's own user endpoint, asked with
 * the token it just gave this server, so no signed token has to be checked.
 */

export interface Identity {
	/** Never changes and is never given to someone else, unlike a name */
	subject: string;
	/** What the page shows */
	name: string;
}

export interface Provider {
	id: string;
	name: string;
	/** Where the browser goes */
	authorize(request: {
		state: string;
		challenge: string;
		redirect: string;
	}): Promise<string>;
	/** Who came back with `code` */
	identify(answer: {
		code: string;
		verifier: string;
		redirect: string;
	}): Promise<Identity>;
}

interface Client {
	id: string;
	secret: string;
}

interface Endpoints {
	authorize: string;
	token: string;
	user: string;
	/** The secret goes in a header, not in the form */
	basic?: boolean;
}

type User = Record<string, unknown>;

const ask = async (url: string, init: RequestInit = {}): Promise<User> => {
	const response = await fetch(url, {
		...init,
		redirect: "error",
		signal: AbortSignal.timeout(10_000),
		headers: {
			Accept: "application/json",
			"User-Agent": "launchleg-cloud",
			...init.headers,
		},
	});
	if (!response.ok)
		throw new Error(`${new URL(url).host} answered ${response.status}`);
	return (await response.json()) as User;
};

const provider = (
	{ id, name }: Pick<Provider, "id" | "name">,
	client: Client,
	scope: string,
	endpoints: () => Promise<Endpoints>,
	read: (user: User) => { subject: unknown; name: unknown },
): Provider => ({
	id,
	name,
	authorize: async ({ state, challenge, redirect }) => {
		const url = new URL((await endpoints()).authorize);
		const query = {
			response_type: "code",
			client_id: client.id,
			redirect_uri: redirect,
			state,
			code_challenge: challenge,
			code_challenge_method: "S256",
			...(scope && { scope }),
		};
		for (const [key, value] of Object.entries(query))
			url.searchParams.set(key, value);
		return url.href;
	},
	identify: async ({ code, verifier, redirect }) => {
		const { token, user, basic } = await endpoints();
		const credentials = [client.id, client.secret]
			.map(encodeURIComponent)
			.join(":");
		const { access_token: access } = await ask(token, {
			method: "POST",
			headers: basic
				? {
						Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
					}
				: {},
			body: new URLSearchParams({
				grant_type: "authorization_code",
				code,
				redirect_uri: redirect,
				code_verifier: verifier,
				...(!basic && { client_id: client.id, client_secret: client.secret }),
			}),
		});
		if (typeof access !== "string") throw new Error(`${name} gave no token`);
		const found = read(
			await ask(user, { headers: { Authorization: `Bearer ${access}` } }),
		);
		if (typeof found.subject !== "string" && typeof found.subject !== "number")
			throw new Error(`${name} didn't say who it is`);
		const subject = String(found.subject);
		if (!subject) throw new Error(`${name} didn't say who it is`);
		return { subject, name: String(found.name || subject).slice(0, 80) };
	},
});

/** What an OpenID Connect server says about itself, asked when first needed. */
const discover = (issuer: string) => {
	let found: Promise<Endpoints> | undefined;
	const load = async (): Promise<Endpoints> => {
		const about = await ask(
			`${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`,
		);
		if (about.issuer !== issuer)
			throw new Error(
				`OIDC_ISSUER is not what it calls itself: ${about.issuer}`,
			);
		const methods = about.token_endpoint_auth_methods_supported;
		return {
			authorize: String(about.authorization_endpoint),
			token: String(about.token_endpoint),
			user: String(about.userinfo_endpoint),
			// Basic is what counts when it doesn't say
			basic: !Array.isArray(methods) || !methods.includes("client_secret_post"),
		};
	};
	return () => {
		found ??= load().catch((err) => {
			found = undefined;
			throw err;
		});
		return found;
	};
};

/** The providers that have a client in the configuration. */
export const openProviders = (config: Config): Provider[] => {
	const providers: Provider[] = [];
	const clientOf = (id?: string, secret?: string) =>
		id && secret ? { id, secret } : undefined;

	const discord = clientOf(
		config.DISCORD_CLIENT_ID,
		config.DISCORD_CLIENT_SECRET,
	);
	if (discord)
		providers.push(
			provider(
				{ id: "discord", name: "Discord" },
				discord,
				"identify",
				async () => ({
					authorize: "https://discord.com/oauth2/authorize",
					token: "https://discord.com/api/oauth2/token",
					user: "https://discord.com/api/users/@me",
				}),
				(user) => ({ subject: user.id, name: user.username }),
			),
		);

	const google = clientOf(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET);
	if (google)
		providers.push(
			provider(
				{ id: "google", name: "Google" },
				google,
				"openid profile",
				async () => ({
					authorize: "https://accounts.google.com/o/oauth2/v2/auth",
					token: "https://oauth2.googleapis.com/token",
					user: "https://openidconnect.googleapis.com/v1/userinfo",
				}),
				(user) => ({ subject: user.sub, name: user.name }),
			),
		);

	const github = clientOf(config.GITHUB_CLIENT_ID, config.GITHUB_CLIENT_SECRET);
	if (github)
		providers.push(
			provider(
				{ id: "github", name: "GitHub" },
				github,
				"",
				async () => ({
					authorize: "https://github.com/login/oauth/authorize",
					token: "https://github.com/login/oauth/access_token",
					user: "https://api.github.com/user",
				}),
				(user) => ({ subject: user.id, name: user.login }),
			),
		);

	const oidc = clientOf(config.OIDC_CLIENT_ID, config.OIDC_CLIENT_SECRET);
	const issuer = config.OIDC_ISSUER;
	if (oidc && issuer)
		providers.push(
			provider(
				{ id: "oidc", name: config.OIDC_NAME },
				oidc,
				"openid profile",
				discover(issuer),
				(user) => ({
					// Another issuer's users are other people
					subject: user.sub && `${issuer} ${user.sub}`,
					name: user.preferred_username ?? user.name ?? user.sub,
				}),
			),
		);
	return providers;
};
