import { RiAddLine } from "@remixicon/react";
import { useState } from "react";
import { Launchers } from "../components/launchers.tsx";
import {
	Button,
	Card,
	LinkToCopy,
	PageTitle,
	Problem,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";

const load = () => read(api.devices.$get());

const AddComputer = () => {
	const [code, setCode] = useState<string>();
	const { busy, error, run } = useAction();
	return (
		<Card
			title="Add a computer"
			actions={
				<Button
					disabled={busy}
					onClick={() =>
						run(async () => {
							const made = await read(api["sign-in-code"].$post());
							setCode(made.code);
						})
					}
				>
					<RiAddLine />
					{code ? "New code" : "Get a code"}
				</Button>
			}
		>
			<p className="text-fg-muted">
				In the launcher on the other computer, open Settings, find Cloud, enter{" "}
				<code className="text-highlight select-all">
					{window.location.origin}
				</code>{" "}
				and choose Connect. Then type the code in the browser that opens.
			</p>
			<Problem>{error}</Problem>
			{code && (
				<LinkToCopy
					key={code}
					url={code}
					hint="Signs in as you, once, within 5 minutes. Don't give it to anyone."
				/>
			)}
		</Card>
	);
};

export const DevicesPage = () => {
	const { data: devices, error, reload } = useLoaded(load);
	return (
		<>
			<PageTitle>Devices</PageTitle>
			{devices ? (
				<Launchers
					devices={devices}
					all="All launchers and every other browser are signed out."
					empty={
						<div className="flex flex-col gap-2 text-fg-muted">
							<p>
								No launcher is connected yet. In the launcher, open Settings,
								find Cloud, enter this address and choose Connect:
							</p>
							<code className="text-highlight select-all">
								{window.location.origin}
							</code>
						</div>
					}
					disconnect={async (id) => {
						await read(
							id
								? api.devices[":id"].$delete({ param: { id } })
								: api.devices.$delete(),
						);
						await reload();
					}}
				/>
			) : (
				<Waiting error={error} />
			)}
			<AddComputer />
		</>
	);
};
