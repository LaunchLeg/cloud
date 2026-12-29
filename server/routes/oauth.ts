import type { Context as HonoContext } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { ApiError } from "../errors.ts";
import type { Identity, Provider } from "../oauth.ts";
import { CODE_LIFE, challengeOf, newToken } from "../services/tokens.ts";

/** What the browser keeps while it is at the provider. */
const tripSchema = z.object({
	provider: z.string(),
	state: z.string(),
	verifier: z.string(),
	/** Who links it to their account; without one, it signs in */
	userId: z.string().optional(),
	/** The page to go back to */
	to: z.string(),
});
type Trip = z.infer<typeof tripSchema>;

const callbackOf = (origin: string, provider: string) =>
	`${origin}/api/panel/oauth/${provider}/callback`;

/** An address on this server; anything else is its front page. */
const pageOf = (origin: string, to: string) => {
	const url = URL.canParse(to, origin) ? new URL(to, origin) : undefined;
	return url?.origin === origin ? url : new URL(origin);
};

/** The way to a provider and back, tied to the browser by a cookie. */
export const trips = (origin: string, providers: readonly Provider[]) => {
	const secure = origin.startsWith("https:");
	const cookie = secure ? "__Host-oauth" : "oauth";
	// Lax: the provider sends the browser back here
	const options = {
		httpOnly: true,
		secure,
		sameSite: "Lax",
		path: "/",
	} as const;

	const find = (id: string) => {
		const provider = providers.find((one) => one.id === id);
		if (!provider) throw new ApiError(404, "not_found");
		return provider;
	};

	const readTrip = (c: HonoContext) => {
		const kept = getCookie(c, cookie);
		deleteCookie(c, cookie, options);
		try {
			return tripSchema.parse(JSON.parse(kept ?? ""));
		} catch {
			return undefined;
		}
	};

	return {
		/** The provider's address to open. */
		start: async (
			c: HonoContext,
			id: string,
			{ to, userId }: Pick<Trip, "to" | "userId">,
		) => {
			const provider = find(id);
			const trip: Trip = {
				provider: id,
				state: newToken(),
				verifier: newToken(),
				userId,
				to,
			};
			const url = await provider
				.authorize({
					state: trip.state,
					challenge: challengeOf(trip.verifier),
					redirect: callbackOf(origin, id),
				})
				.catch((err) => {
					console.error(`Signing in with ${provider.name}:`, err);
					throw new ApiError(502, "oauth_failed");
				});
			setCookie(c, cookie, JSON.stringify(trip), {
				...options,
				maxAge: (2 * CODE_LIFE) / 1000,
			});
			return url;
		},

		/** Back from the provider: `done` with who it is, then the page. */
		finish: async (
			c: HonoContext,
			id: string,
			done: (identity: Identity, userId?: string) => Promise<void>,
		) => {
			const provider = find(id);
			const trip = readTrip(c);
			const page = pageOf(origin, trip?.to ?? "/");
			try {
				const { state, code } = c.req.query();
				if (!trip || trip.provider !== id || !state || trip.state !== state)
					throw new ApiError(400, "oauth_expired");
				// Refused there, or anything else it has to say
				if (!code) throw new ApiError(400, "oauth_cancelled");
				const identity = await provider.identify({
					code,
					verifier: trip.verifier,
					redirect: callbackOf(origin, id),
				});
				await done(identity, trip.userId);
			} catch (err) {
				if (!(err instanceof ApiError))
					console.error(`Signing in with ${provider.name}:`, err);
				page.searchParams.set(
					"problem",
					err instanceof ApiError ? err.code : "oauth_failed",
				);
			}
			return c.redirect(page.href);
		},
	};
};
