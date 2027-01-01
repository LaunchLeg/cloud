import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	displayNameSchema,
	givenPasswordSchema,
	INVITE_DAYS,
	limitsSchema,
	quotaMbSchema,
	registrationSchema,
	usernameSchema,
} from "../../shared/schemas.ts";
import { type Context, inviteUrl, loginUrl } from "../context.ts";
import { ApiError } from "../errors.ts";
import {
	deleteDevice,
	disconnectAll,
	listDevices,
} from "../services/access.ts";
import {
	countBackups,
	deleteBackup,
	deleteGame,
	listBackups,
	lockBackup,
	openBackup,
} from "../services/backups.ts";
import {
	createMember,
	givePassword,
	listMethods,
} from "../services/methods.ts";
import {
	readLimits,
	readRegistration,
	readSettings,
	saveRegistration,
	saveSettings,
} from "../services/settings.ts";
import { DAY } from "../services/tokens.ts";
import {
	changeUser,
	createInvite,
	createLoginLink,
	deleteInvite,
	deleteMember,
	listInvites,
	listUsers,
	readUser,
} from "../services/users.ts";
import { sendBackup } from "./files.ts";
import type { Env } from "./panel.ts";
import { appQuery, idParam, valid } from "./validate.ts";

const MB = 1024 * 1024;

const itemParam = valid("param", z.object({ id: z.uuid(), item: z.uuid() }));

/** What only the owner may do; panel.ts has them signed in before. */
export const admin = (context: Context) => {
	const { db, storage, origin, limits, signIn } = context;
	const withPasswords = () => {
		if (!signIn.passwords) throw new ApiError(400, "passwords_off");
	};

	const users = new Hono<Env>()
		.get("/", async (c) => c.json(await listUsers(db)))
		// Without a password they get in with the link in the answer
		.post(
			"/",
			valid(
				"json",
				z.object({
					username: usernameSchema,
					displayName: displayNameSchema.default(null),
					quotaMb: quotaMbSchema.nullable().default(null),
					given: givenPasswordSchema.optional(),
				}),
			),
			async (c) => {
				const { quotaMb, given, ...name } = c.req.valid("json");
				if (given) withPasswords();
				const { id, username } = await createMember(
					db,
					{ ...name, quotaBytes: quotaMb && quotaMb * MB },
					given,
				);
				const url = given
					? null
					: loginUrl(origin, await createLoginLink(db, id));
				return c.json({ id, username, url });
			},
		)
		.get("/:id", idParam, async (c) => {
			const { id } = c.req.valid("param");
			const [user, devices, methods] = await Promise.all([
				readUser(db, id),
				listDevices(db, id),
				listMethods(db, id),
			]);
			return c.json({ ...user, devices, ...methods });
		})
		.patch(
			"/:id",
			idParam,
			valid(
				"json",
				z.object({
					status: z.enum(["active", "suspended"]).optional(),
					// Null: the server's default
					quotaMb: quotaMbSchema.nullish(),
					username: usernameSchema.optional(),
					displayName: displayNameSchema.optional(),
				}),
			),
			async (c) => {
				const { quotaMb, ...rest } = c.req.valid("json");
				if (![quotaMb, ...Object.values(rest)].some((v) => v !== undefined))
					throw new ApiError(400, "invalid");
				await changeUser(db, c.req.valid("param").id, {
					...rest,
					quotaBytes: quotaMb ? quotaMb * MB : quotaMb,
				});
				return c.body(null, 204);
			},
		)
		.delete("/:id", idParam, async (c) => {
			await deleteMember(db, storage, c.req.valid("param").id);
			return c.body(null, 204);
		})
		.put(
			"/:id/password",
			idParam,
			valid("json", givenPasswordSchema),
			async (c) => {
				withPasswords();
				await givePassword(db, c.req.valid("param").id, c.req.valid("json"));
				return c.body(null, 204);
			},
		)
		.post("/:id/login-link", idParam, async (c) => {
			const { id } = await readUser(db, c.req.valid("param").id);
			return c.json({ url: loginUrl(origin, await createLoginLink(db, id)) });
		})
		.delete("/:id/devices", idParam, async (c) => {
			const { id } = c.req.valid("param");
			const { user, session } = c.var;
			await disconnectAll(db, id, id === user.id ? session.id : undefined);
			return c.body(null, 204);
		})
		.delete("/:id/devices/:item", itemParam, async (c) => {
			const { id, item } = c.req.valid("param");
			await deleteDevice(db, { id }, item);
			return c.body(null, 204);
		})
		.get("/:id/backups", idParam, async (c) =>
			c.json(await listBackups(db, c.req.valid("param").id)),
		)
		.delete("/:id/backups", idParam, appQuery, async (c) => {
			await deleteGame(
				db,
				storage,
				c.req.valid("param").id,
				c.req.valid("query").app,
			);
			return c.body(null, 204);
		})
		.get("/:id/backups/:item/content", itemParam, async (c) => {
			const { id, item } = c.req.valid("param");
			return sendBackup(await openBackup(db, storage, id, item));
		})
		.patch(
			"/:id/backups/:item",
			itemParam,
			valid("json", z.object({ locked: z.boolean() })),
			async (c) => {
				const { id, item } = c.req.valid("param");
				await lockBackup(db, id, item, c.req.valid("json").locked);
				return c.body(null, 204);
			},
		)
		.delete("/:id/backups/:item", itemParam, async (c) => {
			const { id, item } = c.req.valid("param");
			await deleteBackup(db, storage, id, item);
			return c.body(null, 204);
		});

	const invites = new Hono<Env>()
		.get("/", async (c) => c.json(await listInvites(db)))
		.post(
			"/",
			valid(
				"json",
				z.object({
					note: z.string().trim().max(80).optional(),
					quotaMb: quotaMbSchema.nullable().default(null),
					days: z.literal(INVITE_DAYS).default(1),
				}),
			),
			async (c) => {
				const { note, quotaMb, days } = c.req.valid("json");
				const token = await createInvite(db, {
					note,
					quotaBytes: quotaMb && quotaMb * MB,
					life: days * DAY,
				});
				return c.json({ url: inviteUrl(origin, token) });
			},
		)
		.delete("/:id", idParam, async (c) => {
			await deleteInvite(db, c.req.valid("param").id);
			return c.body(null, 204);
		});

	return (
		new Hono<Env>()
			.use(
				createMiddleware<Env>(async (c, next) => {
					if (c.var.user.role !== "owner")
						throw new ApiError(403, "owner_only");
					await next();
				}),
			)
			.get("/overview", async (c) => {
				const [people, open, saves, counted, disk] = await Promise.all([
					listUsers(db),
					listInvites(db),
					countBackups(db),
					readLimits(db, limits),
					// The page is worth showing without it
					storage.space?.().catch(() => undefined),
				]);
				return c.json({
					people,
					invites: open.length,
					saves,
					limits: { total: counted.total, accounts: counted.accounts },
					disk: disk ?? null,
				});
			})
			.get("/settings", async (c) =>
				c.json({
					own: await readSettings(db),
					defaults: limits,
					limits: await readLimits(db, limits),
					registration: await readRegistration(db, context),
					origin,
					storage: storage.kind,
					passwords: signIn.passwords,
					providers: signIn.providers.map(({ id, name }) => ({ id, name })),
				}),
			)
			// All at once: null is the default from the environment
			.put("/settings", valid("json", limitsSchema), async (c) => {
				await saveSettings(db, c.req.valid("json"));
				return c.body(null, 204);
			})
			.put(
				"/settings/registration",
				valid("json", z.object({ registration: registrationSchema })),
				async (c) => {
					const { registration } = c.req.valid("json");
					if (registration === "open" && !signIn.providers.length)
						throw new ApiError(400, "registration_no_provider");
					if (registration === "open" && !context.privacyUrl)
						throw new ApiError(400, "registration_no_privacy");
					await saveRegistration(
						db,
						registration === context.registration ? null : registration,
					);
					return c.body(null, 204);
				},
			)
			.route("/users", users)
			.route("/invites", invites)
	);
};
