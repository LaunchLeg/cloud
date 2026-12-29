import { PassThrough, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
	DeleteObjectCommand,
	GetObjectCommand,
	NoSuchKey,
	PutObjectCommand,
	paginateListObjectsV2,
	S3Client,
} from "@aws-sdk/client-s3";
import type { S3Config } from "../config.ts";
import { MissingFile, type Storage, verify, WrongFile } from "./index.ts";

/** A bucket of AWS S3, or of anything that speaks its API. */
export const s3Storage = (config: S3Config): Storage => {
	const client = new S3Client({
		endpoint: config.S3_ENDPOINT,
		region: config.S3_REGION,
		forcePathStyle: config.S3_FORCE_PATH_STYLE,
		credentials: {
			accessKeyId: config.S3_ACCESS_KEY_ID,
			secretAccessKey: config.S3_SECRET_ACCESS_KEY,
		},
		// Newer checksums, which not every S3-like server knows
		requestChecksumCalculation: "WHEN_REQUIRED",
		responseChecksumValidation: "WHEN_REQUIRED",
	});
	const Bucket = config.S3_BUCKET;
	const keyOf = (key: string) => config.S3_PREFIX + key;

	const remove = async (key: string) => {
		await client.send(new DeleteObjectCommand({ Bucket, Key: keyOf(key) }));
	};

	return {
		kind: "s3",
		async put(key, body, expected) {
			const command = new PutObjectCommand({
				Bucket,
				Key: keyOf(key),
				Body: new PassThrough(),
				ContentLength: expected.size,
				ContentType: "application/zip",
			});
			// The hash is signed, so S3 itself refuses another file. It also lets
			// the client send a stream without reading all of it first.
			command.middlewareStack.add(
				(next) => (args) => {
					const request = args.request as { headers: Record<string, string> };
					request.headers["x-amz-content-sha256"] = expected.sha256;
					return next(args);
				},
				{ step: "build", name: "knownHash" },
			);
			const stop = new AbortController();
			const sent = client.send(command, { abortSignal: stop.signal });
			const read = pipeline(
				body,
				verify(expected),
				command.input.Body as PassThrough,
			).catch((err) => {
				stop.abort();
				throw err;
			});
			const failSoon = sent.catch((err) => {
				// Nothing reads the rest any more
				(command.input.Body as PassThrough).destroy(err);
				throw err;
			});
			const [reading, sending] = await Promise.allSettled([read, failSoon]);
			if (reading.status === "fulfilled" && sending.status === "fulfilled")
				return;
			const wrong =
				reading.status === "rejected" && reading.reason instanceof WrongFile;
			// Some servers don't compare the hash and keep a wrong file
			if (sending.status === "fulfilled") await remove(key);
			if (wrong) throw reading.reason;
			throw sending.status === "rejected" && !stop.signal.aborted
				? sending.reason
				: (reading as PromiseRejectedResult).reason;
		},
		async get(key) {
			try {
				const found = await client.send(
					new GetObjectCommand({ Bucket, Key: keyOf(key) }),
				);
				return found.Body as Readable;
			} catch (err) {
				throw err instanceof NoSuchKey ? new MissingFile(key) : err;
			}
		},
		delete: remove,
		async *list(prefix) {
			const pages = paginateListObjectsV2(
				{ client },
				{ Bucket, Prefix: keyOf(prefix) },
			);
			for await (const page of pages)
				for (const { Key, LastModified } of page.Contents ?? [])
					if (Key && LastModified)
						yield {
							key: Key.slice(config.S3_PREFIX.length),
							modified: LastModified,
						};
		},
	};
};
