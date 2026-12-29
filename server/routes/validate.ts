import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { ApiError } from "../errors.ts";

// Messages of shared/schemas.ts that say more than "invalid"
const CODES = new Set([
	"code_invalid",
	"password_short",
	"username_invalid",
	"username_reserved",
]);

export const valid = <
	Target extends keyof ValidationTargets,
	Schema extends z.ZodType,
>(
	target: Target,
	schema: Schema,
) =>
	zValidator(target, schema, (result) => {
		if (result.success) return;
		const message = result.error.issues[0]?.message ?? "";
		throw new ApiError(400, CODES.has(message) ? message : "invalid");
	});

export const idParam = valid("param", z.object({ id: z.uuid() }));

const REVISION = /^[1-9]\d{0,8}$/;

export const revisionParam = valid(
	"param",
	z.object({ revision: z.string().regex(REVISION).transform(Number) }),
);

export const appQuery = valid(
	"query",
	z.object({ app: z.string().min(1).max(200) }),
);

export const limitBody = (maxSize: number) =>
	bodyLimit({
		maxSize,
		onError: () => {
			throw new ApiError(413, "too_large");
		},
	});
