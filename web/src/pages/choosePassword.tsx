import { useState } from "react";
import { NewPasswordField } from "../components/passwordFields.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Field, Problem, Waiting } from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { useMe } from "../lib/session.tsx";

const load = () => read(api.me.methods.$get());

/** In place of every page while someone has a temporary password. */
export const ChoosePasswordPage = () => {
	const { me, refresh } = useMe();
	const { data, error } = useLoaded(load);
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const saving = useAction();
	return (
		<Centered title="Choose your password">
			<p className="text-fg-muted">
				Hello, {me.displayName ?? me.username}. The password you got is
				temporary. Choose one only you know.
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
							label="Temporary password"
							type="password"
							autoComplete="current-password"
							value={current}
							onChange={(event) => setCurrent(event.target.value)}
							required
						/>
					)}
					<NewPasswordField
						label="New password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required
					/>
					<Problem>{saving.error}</Problem>
					<Button type="submit" variant="primary" disabled={saving.busy}>
						Save and continue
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
				Sign out
			</Button>
		</Centered>
	);
};
