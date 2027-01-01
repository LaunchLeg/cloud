import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	backupSchema,
	documentSchema,
	exchangeSchema,
	type Scope,
} from "../../shared/schemas.ts";
import { type Context, loginUrl } from "../context.ts";
import { ApiError } from "../errors.ts";
import { connectDevice, deleteDevice, readDevice } from "../services/access.ts";
import {
	announceBackup,
	listBackups,
	openBackup,
	receiveBackup,
	storageOf,
} from "../services/backups.ts";
import { readDocument, saveDocument } from "../services/documents.ts";
import { readLimits } from "../services/settings.ts";
import { PANEL_LINK_LIFE } from "../services/tokens.ts";
import { createLoginLink, profileOf } from "../services/users.ts";
import { readBody, sendBackup } from "./files.ts";
import { idParam, limitBody, valid } from "./validate.ts";

type Device = NonNullable<Awaited<ReturnType<typeof readDevice>>>;
interface Env {
	Variables: Device;
}

/** A launcher sees what the server can do here, whatever the version of either. */
const INFO = {
	service: "launchleg-cloud",
	api: 1,
	features: ["data", "saves"],
};

const SMALL = 64 * 1024;
const DOCUMENT = 5 * 1024 * 1024;

const etag = (revision: number) => `"${revision}"`;

/** What launchers use, with the token they got when they were connected. */
export const v1 = ({ db, storage, origin, limits, scheme }: Context) => {
	const device = createMiddleware<Env>(async (c, next) => {
		const token = /^Bearer (\S{20,200})$/.exec(
			c.req.header("Authorization") ?? "",
		)?.[1];
		const found = token && (await readDevice(db, token));
		if (!found) throw new ApiError(401, "unauthorized");
		c.set("device", found.device);
		c.set("user", found.user);
		await next();
	});
	const scope = (needed: Scope) =>
		createMiddleware<Env>(async (c, next) => {
			if (!c.var.device.scopes.includes(needed))
				throw new ApiError(403, "scope_missing");
			await next();
		});

	return new Hono<Env>()
		.get("/info", (c) => c.json({ ...INFO, scheme }))
		.post(
			"/connect/token",
			limitBody(SMALL),
			valid("json", exchangeSchema),
			async (c) => {
				const { code, verifier } = c.req.valid("json");
				return c.json(await connectDevice(db, code, verifier));
			},
		)
		.use(device)
		.delete("/device", async (c) => {
			await deleteDevice(db, c.var.user, c.var.device.id);
			return c.body(null, 204);
		})
		.get("/me", scope("profile"), async (c) =>
			c.json({
				...profileOf(c.var.user),
				storage: await storageOf(db, c.var.user, await readLimits(db, limits)),
			}),
		)
		.post("/panel-link", scope("profile"), async (c) => {
			const token = await createLoginLink(db, c.var.user.id, {
				life: PANEL_LINK_LIFE,
				deviceId: c.var.device.id,
			});
			return c.json({ url: loginUrl(origin, token) });
		})
		.get("/data", scope("data"), async (c) => {
			const document = await readDocument(db, c.var.user.id);
			c.header("ETag", etag(document.revision));
			return c.json(document);
		})
		.put(
			"/data",
			scope("data"),
			limitBody(DOCUMENT),
			valid("json", documentSchema),
			async (c) => {
				// The revision this one was made from; "0" for the first
				const known = /^"(\d{1,9})"$/.exec(c.req.header("If-Match") ?? "")?.[1];
				if (known === undefined) throw new ApiError(428, "revision_missing");
				const revision = await saveDocument(
					db,
					c.var.device,
					Number(known),
					c.req.valid("json"),
				);
				c.header("ETag", etag(revision));
				return c.json({ revision });
			},
		)
		.get(
			"/backups",
			scope("saves"),
			valid("query", z.object({ app: z.string().max(200).optional() })),
			async (c) =>
				c.json(await listBackups(db, c.var.user.id, c.req.valid("query").app)),
		)
		.post(
			"/backups",
			scope("saves"),
			limitBody(SMALL),
			valid("json", backupSchema),
			async (c) =>
				c.json(
					await announceBackup(
						db,
						c.var.device,
						c.req.valid("json"),
						await readLimits(db, limits),
					),
				),
		)
		.put("/backups/:id/content", scope("saves"), idParam, async (c) => {
			await receiveBackup(
				db,
				storage,
				c.var.user.id,
				c.req.valid("param").id,
				readBody(c.req.raw),
				(await readLimits(db, limits)).keep,
			);
			return c.body(null, 204);
		})
		.get("/backups/:id/content", scope("saves"), idParam, async (c) =>
			sendBackup(
				await openBackup(db, storage, c.var.user.id, c.req.valid("param").id),
			),
		);
};
