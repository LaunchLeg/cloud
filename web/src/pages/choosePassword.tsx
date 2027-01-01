import { useState } from "react";
import { useTranslations } from "use-intl";
import { NewPasswordField } from "../components/passwordFields.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Field, Problem, Waiting } from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { useMe } from "../lib/session.tsx";

const load = () => read(api.me.methods.$get());

/** In place of every page while someone has a temporary password. */
export const ChoosePasswordPage = () => {
	const t = useTranslations("choose_password");
	const { me, refresh } = useMe();
	const { data, error } = useLoaded(load);
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const saving = useAction();
	return (
		<Centered title={t("title")}>
			<p className="text-fg-muted">
				{t("intro", { name: me.displayName ?? me.username })}
			</p>
			{!data ? (
				<Waiting error={error} />
			) : (
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						saving.run(async () => {
							const proof = data.askCurrent ? { current } : {};
							await read(
								api.me.password.$put({ json: { ...proof, password } }),
							);
							await refresh();
						});
					}}
				>
					{/* For password managers, to know whose it is */}
					<input
						type="text"
						autoComplete="username"
						value={me.username}
						readOnly
						hidden
					/>
					{data.askCurrent && (
						<Field
							label={t("current")}
							type="password"
							autoComplete="current-password"
							value={current}
							onChange={(event) => setCurrent(event.target.value)}
							required
						/>
					)}
					<NewPasswordField
						label={t("new")}
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required
					/>
					<Problem>{saving.error}</Problem>
					<Button type="submit" variant="primary" disabled={saving.busy}>
						{t("save")}
					</Button>
				</form>
			)}
			<Button
				variant="ghost"
				disabled={saving.busy}
				onClick={() =>
					saving.run(async () => {
						await read(api.logout.$post());
						await refresh();
					})
				}
			>
				{t("sign_out")}
			</Button>
		</Centered>
	);
};
