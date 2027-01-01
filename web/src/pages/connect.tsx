import { RiCheckLine } from "@remixicon/react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { connectSchema } from "../../../shared/schemas.ts";
import { Centered } from "../components/shell.tsx";
import { Button, LinkToCopy, Problem } from "../components/ui.tsx";
import { api, read, useAction } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";
import { SignedOut } from "./signIn.tsx";

const readRequest = () => {
	const query = new URLSearchParams(window.location.search);
	return connectSchema.safeParse({
		name: query.get("name"),
		challenge: query.get("challenge"),
		state: query.get("state"),
		scheme: query.get("scheme"),
		scopes: query.get("scopes")?.split(" "),
	}).data;
};

/** A launcher asks to be connected. */
export const ConnectPage = () => {
	const t = useTranslations("connect");
	const { scheme } = useSite();
	const { me, refresh } = useSession();
	const [request] = useState(readRequest);
	const [allowed, setAllowed] = useState<{ code: string; redirect: string }>();
	const { busy, error, run } = useAction();

	// Signed in meanwhile, in another tab
	useEffect(() => {
		if (me) return;
		const check = () => void refresh();
		window.addEventListener("focus", check);
		return () => window.removeEventListener("focus", check);
	}, [me, refresh]);

	if (!request)
		return (
			<Centered title={t("incomplete.title")}>
				<p className="text-fg-muted">{t("incomplete.text")}</p>
			</Centered>
		);
	if (scheme && request.scheme !== scheme)
		return (
			<Centered title={t("other_launcher.title")}>
				<p className="text-fg-muted">{t("other_launcher.text")}</p>
			</Centered>
		);
	if (!me) return <SignedOut />;
	if (allowed)
		return (
			<Centered title={t("done.title")}>
				<p className="text-fg-muted">
					{t.rich("done.text", {
						again: (text) => (
							<a href={allowed.redirect} className="text-highlight underline">
								{text}
							</a>
						),
					})}
				</p>
				<LinkToCopy url={allowed.code} hint={t("done.hint")} />
			</Centered>
		);
	return (
		<Centered title={t("ask.title")}>
			<p className="text-fg-muted">
				{t.rich("ask.text", {
					computer: request.name,
					username: me.username,
					b: (text) => (
						<strong className="font-medium text-fg wrap-anywhere">
							{text}
						</strong>
					),
				})}
			</p>
			<ul className="flex flex-col gap-2 text-fg-muted">
				{request.scopes.map((scope) => (
					<li key={scope} className="flex gap-2">
						<RiCheckLine className="mt-px size-4.5 shrink-0 text-highlight" />
						{t(`scopes.${scope}`)}
					</li>
				))}
			</ul>
			<p className="text-fg-subtle">{t("ask.warning")}</p>
			<Problem>{error}</Problem>
			<Button
				variant="primary"
				disabled={busy}
				onClick={() =>
					run(async () => {
						const answer = await read(api.connect.$post({ json: request }));
						setAllowed(answer);
						window.location.href = answer.redirect;
					})
				}
			>
				{t("ask.button")}
			</Button>
		</Centered>
	);
};
