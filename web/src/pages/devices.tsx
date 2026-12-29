import { RiAddLine, RiLinkUnlinkM } from "@remixicon/react";
import { useState } from "react";
import {
	Button,
	Card,
	Confirm,
	LinkToCopy,
	Problem,
	Row,
	Rows,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { date } from "../lib/format.ts";

const load = () => read(api.devices.$get());
type Device = Awaited<ReturnType<typeof load>>[number];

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
	const [asked, setAsked] = useState<Device | "all">();
	const action = useAction();
	if (!devices) return <Waiting error={error} />;
	const all = asked === "all";
	return (
		<>
			<Card
				title="Connected launchers"
				actions={
					devices.length > 0 && (
						<Button variant="ghost" onClick={() => setAsked("all")}>
							Disconnect everything
						</Button>
					)
				}
			>
				{devices.length ? (
					<Rows>
						{devices.map((device) => (
							<Row
								key={device.id}
								title={device.name}
								actions={
									<Button
										aria-label={`Disconnect ${device.name}`}
										onClick={() => setAsked(device)}
									>
										<RiLinkUnlinkM />
										Disconnect
									</Button>
								}
							>
								Last seen {date(device.lastSeenAt)}, connected{" "}
								{date(device.createdAt)}
							</Row>
						))}
					</Rows>
				) : (
					<div className="flex flex-col gap-2 text-fg-muted">
						<p>
							No launcher is connected yet. In the launcher, open Settings, find
							Cloud, enter this address and choose Connect:
						</p>
						<code className="text-highlight select-all">
							{window.location.origin}
						</code>
					</div>
				)}
			</Card>
			<AddComputer />
			{asked && (
				<Confirm
					title={
						asked === "all"
							? "Disconnect every launcher?"
							: `Disconnect ${asked.name}?`
					}
					action="Disconnect"
					busy={action.busy}
					error={action.error}
					onClose={() => setAsked(undefined)}
					onConfirm={() =>
						action.run(async () => {
							await read(
								asked === "all"
									? api.devices.$delete()
									: api.devices[":id"].$delete({ param: { id: asked.id } }),
							);
							await reload();
							setAsked(undefined);
						})
					}
				>
					<p>
						{all
							? "All launchers and every other browser are signed out. "
							: "It stops syncing, and the panel it opened is signed out. "}
						Your saves and data stay here and on your computers.
					</p>
				</Confirm>
			)}
		</>
	);
};
