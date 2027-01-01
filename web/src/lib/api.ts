import { hc } from "hono/client";
import { useCallback, useEffect, useState } from "react";
import type { PanelApi } from "../../../server/routes/panel.ts";
import { useErrorText } from "./i18n.tsx";

export const api = hc<PanelApi>("/api/panel");

/** What went wrong, by the code the server gave: a text in `errors` of the locales. */
export class RequestError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string) {
		super(code);
		this.status = status;
		this.code = code;
	}
}

interface Answer<T> {
	ok: boolean;
	status: number;
	json(): Promise<T>;
}

/** The answer's data; rejects with a message to show. */
export const read = async <T>(asked: Promise<Answer<T>>): Promise<T> => {
	const response = await asked.catch(() => {
		throw new RequestError(0, "unreachable");
	});
	if (response.ok)
		return response.status === 204 ? (undefined as T) : response.json();
	const body = (await response.json().catch(() => ({}))) as { error?: string };
	throw new RequestError(response.status, body.error ?? "");
};

/** Loads something for a page. `load` has to be the same function every time. */
export const useLoaded = <T>(load: () => Promise<T>) => {
	const [data, setData] = useState<T>();
	const [error, setError] = useState<unknown>();
	const reload = useCallback(async () => {
		try {
			setData(await load());
			setError(undefined);
		} catch (err) {
			setError(err);
		}
	}, [load]);
	useEffect(() => {
		void reload();
	}, [reload]);
	return { data, error, reload };
};

/** Runs what a button does: busy meanwhile, and the error after. */
export const useAction = () => {
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<unknown>();
	const errorText = useErrorText();
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		setFailure(undefined);
		try {
			await work();
		} catch (err) {
			setFailure(err);
		} finally {
			setBusy(false);
		}
	};
	return { busy, error: failure ? errorText(failure) : undefined, run };
};
