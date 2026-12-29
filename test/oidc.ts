import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { challengeOf } from "../server/services/tokens.ts";

/** An OpenID Connect server that signs in whoever `as` says, without asking. */
export const startOidc = async (port = 0) => {
	const app = new Hono();
	const codes = new Map<
		string,
		{ challenge: string; redirect: string; user: typeof oidc.as }
	>();
	const tokens = new Map<string, typeof oidc.as>();
	const oidc = {
		issuer: "",
		as: { sub: "1", preferred_username: "someone" },
		close: () => {},
	};

	app.get("/.well-known/openid-configuration", (c) =>
		c.json({
			issuer: oidc.issuer,
			authorization_endpoint: `${oidc.issuer}/authorize`,
			token_endpoint: `${oidc.issuer}/token`,
			userinfo_endpoint: `${oidc.issuer}/userinfo`,
		}),
	);
	app.get("/authorize", (c) => {
		const query = c.req.query();
		const code = randomUUID();
		codes.set(code, {
			challenge: query.code_challenge ?? "",
			redirect: query.redirect_uri ?? "",
			user: oidc.as,
		});
		const back = new URL(query.redirect_uri ?? "");
		back.searchParams.set("code", code);
		back.searchParams.set("state", query.state ?? "");
		return c.redirect(back.href);
	});
	app.post("/token", async (c) => {
		const form = await c.req.parseBody();
		const code = String(form.code);
		const given = codes.get(code);
		codes.delete(code);
		if (
			c.req.header("Authorization") !== `Basic ${btoa("client:secret")}` ||
			given?.challenge !== challengeOf(String(form.code_verifier)) ||
			given.redirect !== form.redirect_uri
		)
			return c.json({ error: "invalid_grant" }, 400);
		const token = randomUUID();
		tokens.set(token, given.user);
		return c.json({ access_token: token, token_type: "Bearer" });
	});
	app.get("/userinfo", (c) => {
		const token = c.req.header("Authorization")?.replace("Bearer ", "") ?? "";
		const user = tokens.get(token);
		return user ? c.json(user) : c.json({ error: "invalid_token" }, 401);
	});

	await new Promise<void>((resolve) => {
		const server = serve({ fetch: app.fetch, port }, (address) => {
			oidc.issuer = `http://localhost:${address.port}`;
			oidc.close = () => server.close();
			resolve();
		});
	});
	return oidc;
};
