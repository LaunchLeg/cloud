import { hc } from "hono/client";
import { useCallback, useEffect, useState } from "react";
import type { PanelApi } from "../../../server/routes/panel.ts";

export const api = hc<PanelApi>("/api/panel");

const MESSAGES: Record<string, string> = {
	link_expired: "This link was used already or is too old. Ask for a new one.",
	code_invalid: "This code is wrong, was used already or is too old.",
	password_wrong: "The username or the password is wrong.",
	password_short: "Use at least 10 characters.",
	password_needed: "Enter your current password.",
	password_same: "Choose another one than the temporary password.",
	password_expired:
		"This temporary password is too old. Ask the server's owner for a new one.",
	password_temporary: "Choose your own password first. Reload the page.",
	passwords_off: "Passwords are turned off on this server.",
	current_wrong: "The current password is wrong.",
	too_many_attempts:
		"Too many wrong passwords. Wait 15 minutes, or sign in another way.",
	last_method:
		"This is your only way to sign in by yourself. Add another one first.",
	identity_unknown:
		"No account here is linked to that one. Sign in another way, then link it under Account.",
	identity_taken: "That account is already linked to someone here.",
	other_launcher: "This server is for another launcher.",
	signup_expired: "That took too long. Sign in with that account again.",
	accounts_full:
		"This server has no room for more accounts. Ask its owner for an invitation.",
	too_many_accounts:
		"Too many accounts were made from your network today. Try again tomorrow.",
	registration_closed:
		"This server takes no new accounts now. Ask its owner for an invitation.",
	registration_no_provider:
		"Turn on a way to sign in with an account elsewhere first, in the server's .env file.",
	registration_no_privacy:
		"Set PRIVACY_URL first, in the server's .env file: people have to know what happens with their data.",
	oauth_failed: "The other service didn't answer as it should. Try again.",
	oauth_cancelled: "Signing in there was cancelled.",
	oauth_expired: "That took too long or began in another browser. Try again.",
	username_taken: "Someone here has this username already.",
	username_reserved: "This username can't be used.",
	username_invalid: "Use 3 to 20 letters a-z, digits, hyphens or underscores.",
	username_mismatch: "That isn't your username.",
	suspended: "This account is suspended. Ask the server's owner.",
	unauthorized: "You are signed out. Open your sign-in link again.",
	not_found: "It isn't there any more. Reload the page.",
	wrong_origin:
		"This isn't the server's own address (PUBLIC_URL). Open the panel there.",
	data_changed:
		"A launcher synced something new meanwhile. Reload the page and look again.",
	invalid: "The server didn't accept that.",
};

export const messageOf = (code: string) =>
	MESSAGES[code] ?? "Something went wrong on the server. Try again.";

export class RequestError extends Error {
	readonly status: number;

	constructor(status: number, code: string) {
		super(messageOf(code));
		this.status = status;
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
		throw new Error("The server can't be reached. Check your connection.");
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
	const [error, setError] = useState<string>();
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		setError(undefined);
		try {
			await work();
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusy(false);
		}
	};
	return { busy, error, run };
};
