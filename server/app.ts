import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { Context } from "./context.ts";
import { ApiError } from "./errors.ts";
import { panel } from "./routes/panel.ts";
import { v1 } from "./routes/v1.ts";

/** `web`: the folder of the built panel; without it, only the API answers. */
export const createApp = (context: Context, web?: string) => {
	const app = new Hono();
	app.use(
		secureHeaders({
			contentSecurityPolicy: {
				defaultSrc: ["'self'"],
				imgSrc: ["'self'", "data:"],
				objectSrc: ["'none'"],
				baseUri: ["'none'"],
				formAction: ["'self'"],
				frameAncestors: ["'none'"],
			},
			// Not for other names under this one: they may be anything
			strictTransportSecurity: "max-age=15552000",
			xFrameOptions: "DENY",
			referrerPolicy: "no-referrer",
		}),
	);
	app.use("/api/*", async (c, next) => {
		await next();
		if (!c.res.headers.has("Cache-Control"))
			c.header("Cache-Control", "no-store");
	});
	app.route("/api/v1", v1(context));
	app.route("/api/panel", panel(context));
	app.all("/api/*", () => {
		throw new ApiError(404, "not_found");
	});
	app.get("/health", (c) => c.text("ok"));

	if (web) {
		app.use(
			"/assets/*",
			serveStatic({
				root: web,
				onFound: (_path, c) =>
					c.header("Cache-Control", "public, max-age=31536000, immutable"),
			}),
		);
		app.use("/logo.svg", serveStatic({ root: web }));
		// The pages are the panel's own to tell apart
		app.get(
			"*",
			serveStatic({
				root: web,
				path: "index.html",
				onFound: (_path, c) => c.header("Cache-Control", "no-cache"),
			}),
		);
	}

	app.onError((err, c) => {
		if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
		if (err instanceof HTTPException)
			return c.json({ error: "invalid" }, err.status);
		console.error(`${c.req.method} ${c.req.path}:`, err);
		return c.json({ error: "server_error" }, 500);
	});
	return app;
};
