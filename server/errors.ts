import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An error to answer with: `{ "error": code }`. */
export class ApiError extends Error {
	readonly status: ContentfulStatusCode;
	readonly code: string;

	constructor(status: ContentfulStatusCode, code: string) {
		super(code);
		this.status = status;
		this.code = code;
	}
}
