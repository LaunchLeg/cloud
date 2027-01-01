import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { type Context, inviteUrl } from "./context.ts";
import { forgetExpired } from "./services/access.ts";
import { cleanBackups } from "./services/backups.ts";
import { DAY, HOUR } from "./services/tokens.ts";
import { deleteInactive, ownerInvite } from "./services/users.ts";

const clean = async ({ db, storage }: Context) => {
	try {
		await forgetExpired(db);
		await cleanBackups(db, storage);
	} catch (err) {
		console.error("Cleaning up failed:", err);
	}
};

/**
 * Only once the server has been up for a day: a wrong setting can still be put
 * right, and launchers can show up after it was down.
 */
const cleanAccounts = async ({ db, storage, inactiveMonths }: Context) => {
	if (!inactiveMonths) return;
	try {
		const count = await deleteInactive(db, storage, inactiveMonths);
		if (count)
			console.log(
				`Deleted accounts nobody used for ${inactiveMonths} months: ${count}`,
			);
	} catch (err) {
		console.error("Deleting unused accounts failed:", err);
	}
};

/** Answers until the process is told to stop, then calls `close`. */
export const run = async (
	context: Context,
	{
		port,
		web,
		close,
	}: { port: number; web?: string; close: () => Promise<void> },
) => {
	const invite = await ownerInvite(context.db);
	const server = serve({
		fetch: createApp(context, web).fetch,
		port,
	}) as Server;
	// A large backup over a slow connection takes a while
	server.requestTimeout = HOUR;
	server.once("listening", () => {
		console.log(`LaunchLeg Cloud runs at ${context.origin} (port ${port})`);
		if (invite)
			console.log(
				`\nMake the owner's account with this link, within a day:\n\n  ${inviteUrl(context.origin, invite)}\n`,
			);
	});
	server.once("error", (err) => {
		console.error(err.message);
		process.exit(1);
	});
	void clean(context);
	const timer = setInterval(async () => {
		await cleanAccounts(context);
		await clean(context);
	}, DAY);

	const stop = () => {
		clearInterval(timer);
		server.close(() => close().finally(() => process.exit(0)));
		server.closeIdleConnections();
		// A download that never ends doesn't keep the server up
		setTimeout(() => process.exit(0), 10_000).unref();
	};
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
};
