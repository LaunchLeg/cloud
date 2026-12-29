import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import type { openBackup } from "../services/backups.ts";

/** Sends a backup as a file to save, never one to show. */
export const sendBackup = ({
	backup,
	body,
}: Awaited<ReturnType<typeof openBackup>>) =>
	new Response(Readable.toWeb(body) as globalThis.ReadableStream, {
		headers: {
			"Content-Type": "application/zip",
			"Content-Length": String(backup.size),
			// Letters, digits and spaces only, see backupSchema
			"Content-Disposition": `attachment; filename="${backup.file}"`,
			"Cache-Control": "private, no-store",
		},
	});

export const readBody = (request: Request) =>
	request.body
		? Readable.fromWeb(request.body as ReadableStream)
		: Readable.from([]);
