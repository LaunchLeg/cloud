import { Hono, type Context as HonoContext } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	connectSchema,
	displayNameSchema,
	newPasswordSchema,
	signInCodeSchema,
	tokenSchema,
	usernameSchema,
} from "../../shared/schemas.ts";
import type { Context } from "../context.ts";
import { ApiError } from "../errors.ts";
import {
	allowDevice,
	deleteDevice,
	disconnectAll,
	endSession,
	listDevices,
	readSession,
	startSession,
} from "../services/access.ts";
import {
	deleteBackup,
	deleteGame,
	listBackups,
	lockBackup,
	openBackup,
	storageOf,
} from "../services/backups.ts";
import {
	compareRevision,
	readLibrary,
	restoreRevision,
} from "../services/documents.ts";
import {
	checkPassword,
	findIdentity,
	joinWithInvite,
	linkIdentity,
	readMethods,
	removePassword,
	setPassword,
	unlinkIdentity,
} from "../services/methods.ts";
import { readLimits, readRegistration } from "../services/settings.ts";
import {
	cancelSignup,
	finishSignup,
	isFull,
	readSignup,
	startSignup,
} from "../services/signups.ts";
import { SESSION_LIFE, SIGNUP_LIFE } from "../services/tokens.ts";
import {
	createSignInCode,
	deleteMember,
	profileOf,
	redeemLoginLink,
	redeemSignInCode,
	renameUser,
} from "../services/users.ts";
import { admin } from "./admin.ts";
import { sendBackup } from "./files.ts";
import { trips } from "./oauth.ts";
import {
	appQuery,
	idParam,
	limitBody,
	revisionParam,
	valid,
} from "./validate.ts";

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;
export interface Env {
	Variables: Omit<Session, "renewed">;
}

const nameSchema = z.object({
	username: usernameSchema,
	displayName: displayNameSchema.default(null),
});

const tripSchema = z.object({ to: z.string().max(1500).default("/") });
const currentSchema = z.object({ current: z.string().max(200).optional() });

/**
 * Whose request it is, as the proxy in front of this server says: the last one
 * in the list, since a browser can send the header too.
 */
const addressOf = (c: HonoContext) =>
	c.req.header("X-Forwarded-For")?.split(",").at(-1)?.trim();

/** What the panel's pages use, with a browser's session. */
export const panel = (context: Context) => {
	const { db, storage, origin, limits, signIn, scheme } = context;
	const secure = origin.startsWith("https:");
	// The prefix makes browsers refuse one that another subdomain set
	const cookie = secure ? "__Host-session" : "session";
	const options = {
		httpOnly: true,
		secure,
		sameSite: "Lax",
		path: "/",
	} as const;
	const remember = (c: HonoContext, token: string) =>
		setCookie(c, cookie, token, { ...options, maxAge: SESSION_LIFE / 1000 });

	// Who came from a provider and has yet to choose a username
	const signupCookie = secure ? "__Host-signup" : "signup";
	const isOpen = async () => (await readRegistration(db, context)) === "open";

	const oauth = trips(origin, signIn.providers);
	const withPasswords = createMiddleware(async (_c, next) => {
		if (!signIn.passwords) throw new ApiError(404, "not_found");
		await next();
	});

	const currentSession = (c: HonoContext) => {
		const token = getCookie(c, cookie);
		return token ? readSession(db, token) : undefined;
	};
	// Without passwords there is nothing to sign in with, nor a way to change it
	const mustChoose = ({ temporary }: Env["Variables"]) =>
		signIn.passwords && temporary === true;
	const settled = createMiddleware<Env>(async (c, next) => {
		if (mustChoose(c.var)) throw new ApiError(403, "password_temporary");
		await next();
	});
	const session = createMiddleware<Env>(async (c, next) => {
		const found = await currentSession(c);
		if (!found) throw new ApiError(401, "unauthorized");
		c.set("user", found.user);
		c.set("session", found.session);
		c.set("temporary", found.temporary);
		if (found.renewed) remember(c, getCookie(c, cookie) as string);
		await next();
	});
	return (
		new Hono<Env>()
			.use(limitBody(64 * 1024))
			// Another site can't make a browser that is signed in change anything
			.use(async (c, next) => {
				if (
					c.req.method !== "GET" &&
					c.req.method !== "HEAD" &&
					c.req.header("Origin") !== origin
				)
					throw new ApiError(403, "wrong_origin");
				await next();
			})
			.post(
				"/login",
				valid("json", z.object({ token: tokenSchema })),
				async (c) => {
					const link = await redeemLoginLink(db, c.req.valid("json").token);
					remember(c, await startSession(db, link.userId, link.deviceId));
					return c.body(null, 204);
				},
			)
			/** What the pages need before anyone signs in */
			.get("/site", (c) =>
				c.json({
					name: context.name,
					logo: context.brand.logo,
					privacyUrl: context.privacyUrl,
					termsUrl: context.termsUrl,
					inactiveMonths: context.inactiveMonths,
					scheme,
				}),
			)
			.get("/sign-in", async (c) => {
				const { accounts } = await readLimits(db, limits);
				const open = (await isOpen()) && !(await isFull(db, accounts));
				const token = getCookie(c, signupCookie);
				return c.json({
					passwords: signIn.passwords,
					providers: signIn.providers.map(({ id, name }) => ({ id, name })),
					/** Whether anyone can make an account */
					open,
					signup: (open && token && (await readSignup(db, token))) || null,
				});
			})
			.post("/signup", valid("json", nameSchema), async (c) => {
				if (!(await isOpen())) throw new ApiError(403, "registration_closed");
				const token = getCookie(c, signupCookie);
				if (!token) throw new ApiError(410, "signup_expired");
				const user = await finishSignup(db, token, c.req.valid("json"), {
					accounts: (await readLimits(db, limits)).accounts,
					address: addressOf(c),
					perAddress: context.accountsPerAddress,
				});
				deleteCookie(c, signupCookie, options);
				remember(c, await startSession(db, user.id));
				return c.body(null, 204);
			})
			.delete("/signup", async (c) => {
				const token = getCookie(c, signupCookie);
				if (token) await cancelSignup(db, token);
				deleteCookie(c, signupCookie, options);
				return c.body(null, 204);
			})
			.post(
				"/login/password",
				withPasswords,
				valid(
					"json",
					z.object({
						username: z.string().trim().toLowerCase().max(40),
						password: z.string().max(200),
					}),
				),
				async (c) => {
					const { username, password } = c.req.valid("json");
					const user = await checkPassword(
						db,
						username,
						password,
						addressOf(c),
					);
					remember(c, await startSession(db, user.id));
					return c.body(null, 204);
				},
			)
			.post("/oauth/:provider", valid("json", tripSchema), async (c) =>
				c.json({
					url: await oauth.start(c, c.req.param("provider"), {
						to: c.req.valid("json").to,
					}),
				}),
			)
			.get("/oauth/:provider/callback", (c) => {
				const id = c.req.param("provider");
				return oauth.finish(c, id, async (identity, userId) => {
					if (!userId) {
						const found = await findIdentity(db, id, identity);
						if (found) {
							remember(c, await startSession(db, found));
							return;
						}
						if (!(await isOpen())) throw new ApiError(404, "identity_unknown");
						if (await isFull(db, (await readLimits(db, limits)).accounts))
							throw new ApiError(403, "accounts_full");
						// The sign-in page then asks for a username
						setCookie(c, signupCookie, await startSignup(db, id, identity), {
							...options,
							maxAge: SIGNUP_LIFE / 1000,
						});
						return;
					}
					// Signed out, or as someone else, since
					if ((await currentSession(c))?.user.id !== userId)
						throw new ApiError(401, "unauthorized");
					await linkIdentity(db, userId, id, identity);
				});
			})
			.post(
				"/login/code",
				valid("json", z.object({ code: signInCodeSchema })),
				async (c) => {
					const link = await redeemSignInCode(db, c.req.valid("json").code);
					remember(c, await startSession(db, link.userId, link.deviceId));
					return c.body(null, 204);
				},
			)
			.post(
				"/invite",
				valid(
					"json",
					nameSchema.extend({
						token: tokenSchema,
						password: newPasswordSchema.optional(),
					}),
				),
				async (c) => {
					const { token, password, ...name } = c.req.valid("json");
					if (password && !signIn.passwords)
						throw new ApiError(400, "passwords_off");
					const user = await joinWithInvite(db, token, name, password);
					remember(c, await startSession(db, user.id));
					return c.body(null, 204);
				},
			)
			.use(session)
			.get("/me", async (c) =>
				c.json({
					...profileOf(c.var.user),
					role: c.var.user.role,
					// Nothing else answers until they chose their own
					choosePassword: mustChoose(c.var),
					storage: await storageOf(
						db,
						c.var.user,
						await readLimits(db, limits),
					),
				}),
			)
			.get("/me/methods", async (c) =>
				c.json(await readMethods(db, c.var.user.id, c.var.session)),
			)
			.put(
				"/me/password",
				withPasswords,
				valid("json", currentSchema.extend({ password: newPasswordSchema })),
				async (c) => {
					const { current, password } = c.req.valid("json");
					await setPassword(
						db,
						{ ...c.var, current, address: addressOf(c) },
						password,
					);
					return c.body(null, 204);
				},
			)
			.post("/logout", async (c) => {
				await endSession(db, c.var.session.id);
				deleteCookie(c, cookie, options);
				return c.body(null, 204);
			})
			.use(settled)
			.delete("/me/password", valid("json", currentSchema), async (c) => {
				const { current } = c.req.valid("json");
				await removePassword(
					db,
					{ ...c.var, current, address: addressOf(c) },
					signIn,
				);
				return c.body(null, 204);
			})
			.post("/me/identities/:provider", valid("json", tripSchema), async (c) =>
				c.json({
					url: await oauth.start(c, c.req.param("provider"), {
						to: c.req.valid("json").to,
						userId: c.var.user.id,
					}),
				}),
			)
			.delete("/me/identities/:provider", async (c) => {
				const provider = c.req.param("provider");
				await unlinkIdentity(db, c.var.user.id, provider, signIn);
				return c.body(null, 204);
			})
			.post("/sign-in-code", async (c) => {
				const { user, session } = c.var;
				const code = await createSignInCode(db, user.id, session.deviceId);
				return c.json({ code: `${code.slice(0, 5)}-${code.slice(5)}` });
			})
			.patch("/me", valid("json", nameSchema), async (c) =>
				c.json(
					profileOf(await renameUser(db, c.var.user.id, c.req.valid("json"))),
				),
			)
			.delete(
				"/me",
				// Typed by hand, so no stray click deletes an account
				valid("json", z.object({ username: z.string() })),
				async (c) => {
					const { user } = c.var;
					if (c.req.valid("json").username !== user.username)
						throw new ApiError(400, "username_mismatch");
					if (user.role === "owner") throw new ApiError(403, "owner_stays");
					await deleteMember(db, storage, user.id);
					deleteCookie(c, cookie, options);
					return c.body(null, 204);
				},
			)
			.post("/connect", valid("json", connectSchema), async (c) => {
				const request = c.req.valid("json");
				// Its data would mix with that of the launcher this is for
				if (scheme && request.scheme !== scheme)
					throw new ApiError(403, "other_launcher");
				const code = await allowDevice(db, c.var.user.id, request);
				const query = new URLSearchParams({ code, state: request.state });
				return c.json({
					code,
					redirect: `${request.scheme}://cloud/connect?${query}`,
				});
			})
			.get("/devices", async (c) =>
				c.json(await listDevices(db, c.var.user.id)),
			)
			.delete("/devices", async (c) => {
				await disconnectAll(db, c.var.user.id, c.var.session.id);
				return c.body(null, 204);
			})
			.delete("/devices/:id", idParam, async (c) => {
				await deleteDevice(db, c.var.user, c.req.valid("param").id);
				return c.body(null, 204);
			})
			.get("/library", async (c) =>
				c.json(await readLibrary(db, c.var.user.id)),
			)
			.get("/library/:revision/changes", revisionParam, async (c) =>
				c.json(
					await compareRevision(
						db,
						c.var.user.id,
						c.req.valid("param").revision,
					),
				),
			)
			.post(
				"/library/:revision/restore",
				revisionParam,
				// The newest version they saw, so nothing newer is lost unseen
				valid("json", z.object({ newest: z.int().positive() })),
				async (c) => {
					await restoreRevision(
						db,
						c.var.user.id,
						c.req.valid("param").revision,
						c.req.valid("json").newest,
					);
					return c.body(null, 204);
				},
			)
			.get("/backups", async (c) =>
				c.json(await listBackups(db, c.var.user.id)),
			)
			.delete("/backups", appQuery, async (c) => {
				await deleteGame(db, storage, c.var.user.id, c.req.valid("query").app);
				return c.body(null, 204);
			})
			.get("/backups/:id/content", idParam, async (c) =>
				sendBackup(
					await openBackup(db, storage, c.var.user.id, c.req.valid("param").id),
				),
			)
			.patch(
				"/backups/:id",
				idParam,
				valid("json", z.object({ locked: z.boolean() })),
				async (c) => {
					await lockBackup(
						db,
						c.var.user.id,
						c.req.valid("param").id,
						c.req.valid("json").locked,
					);
					return c.body(null, 204);
				},
			)
			.delete("/backups/:id", idParam, async (c) => {
				await deleteBackup(db, storage, c.var.user.id, c.req.valid("param").id);
				return c.body(null, 204);
			})
			.route("/admin", admin(context))
	);
};

export type PanelApi = ReturnType<typeof panel>;
