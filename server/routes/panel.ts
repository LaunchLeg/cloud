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
import { type Context, inviteUrl, loginUrl } from "../context.ts";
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
	listBackups,
	lockBackup,
	openBackup,
	storageOf,
} from "../services/backups.ts";
import {
	checkPassword,
	findIdentity,
	linkIdentity,
	readMethods,
	removePassword,
	setPassword,
	unlinkIdentity,
} from "../services/methods.ts";
import { SESSION_LIFE } from "../services/tokens.ts";
import {
	acceptInvite,
	changeMember,
	createInvite,
	createLoginLink,
	createSignInCode,
	deleteInvite,
	deleteMember,
	listInvites,
	listUsers,
	profileOf,
	redeemLoginLink,
	redeemSignInCode,
	renameUser,
} from "../services/users.ts";
import { sendBackup } from "./files.ts";
import { trips } from "./oauth.ts";
import { idParam, limitBody, valid } from "./validate.ts";

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;
interface Env {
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

const MB = 1024 * 1024;

/** What the panel's pages use, with a browser's session. */
export const panel = ({ db, storage, origin, limits, signIn }: Context) => {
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

	const oauth = trips(origin, signIn.providers);
	const withPasswords = createMiddleware(async (_c, next) => {
		if (!signIn.passwords) throw new ApiError(404, "not_found");
		await next();
	});

	const currentSession = (c: HonoContext) => {
		const token = getCookie(c, cookie);
		return token ? readSession(db, token) : undefined;
	};
	const session = createMiddleware<Env>(async (c, next) => {
		const found = await currentSession(c);
		if (!found) throw new ApiError(401, "unauthorized");
		c.set("user", found.user);
		c.set("session", found.session);
		if (found.renewed) remember(c, getCookie(c, cookie) as string);
		await next();
	});
	const owner = createMiddleware<Env>(async (c, next) => {
		if (c.var.user.role !== "owner") throw new ApiError(403, "owner_only");
		await next();
	});

	const users = new Hono<Env>()
		.use(owner)
		.get("/", async (c) => c.json(await listUsers(db)))
		.patch(
			"/:id",
			idParam,
			valid(
				"json",
				z.object({
					status: z.enum(["active", "suspended"]).optional(),
					// Null: the server's default
					quotaMb: z.int().positive().max(100_000_000).nullish(),
				}),
			),
			async (c) => {
				const { status, quotaMb } = c.req.valid("json");
				if (status === undefined && quotaMb === undefined)
					throw new ApiError(400, "invalid");
				await changeMember(db, c.req.valid("param").id, {
					status,
					quotaBytes: quotaMb ? quotaMb * MB : quotaMb,
				});
				return c.body(null, 204);
			},
		)
		.delete("/:id", idParam, async (c) => {
			await deleteMember(db, storage, c.req.valid("param").id);
			return c.body(null, 204);
		})
		.post("/:id/login-link", idParam, async (c) => {
			const { id } = c.req.valid("param");
			if (!(await listUsers(db)).some((user) => user.id === id))
				throw new ApiError(404, "not_found");
			return c.json({ url: loginUrl(origin, await createLoginLink(db, id)) });
		});

	const invites = new Hono<Env>()
		.use(owner)
		.get("/", async (c) => c.json(await listInvites(db)))
		.post(
			"/",
			valid("json", z.object({ note: z.string().trim().max(80).optional() })),
			async (c) =>
				c.json({
					url: inviteUrl(
						origin,
						await createInvite(db, { note: c.req.valid("json").note }),
					),
				}),
		)
		.delete("/:id", idParam, async (c) => {
			await deleteInvite(db, c.req.valid("param").id);
			return c.body(null, 204);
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
			.get("/sign-in", (c) =>
				c.json({
					passwords: signIn.passwords,
					providers: signIn.providers.map(({ id, name }) => ({ id, name })),
				}),
			)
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
						remember(c, await startSession(db, found));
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
				valid("json", nameSchema.extend({ token: tokenSchema })),
				async (c) => {
					const { token, ...name } = c.req.valid("json");
					const user = await acceptInvite(db, token, name);
					remember(c, await startSession(db, user.id));
					return c.body(null, 204);
				},
			)
			.use(session)
			.post("/logout", async (c) => {
				await endSession(db, c.var.session.id);
				deleteCookie(c, cookie, options);
				return c.body(null, 204);
			})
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
			.get("/me", async (c) =>
				c.json({
					...profileOf(c.var.user),
					role: c.var.user.role,
					storage: await storageOf(db, c.var.user, limits),
				}),
			)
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
			.get("/backups", async (c) =>
				c.json(await listBackups(db, c.var.user.id)),
			)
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
			.route("/users", users)
			.route("/invites", invites)
	);
};

export type PanelApi = ReturnType<typeof panel>;
