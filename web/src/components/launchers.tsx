import { RiLinkUnlinkM } from "@remixicon/react";
import { type ReactNode, useState } from "react";
import { useAction } from "../lib/api.ts";
import { date } from "../lib/format.ts";
import { Button, Card, Confirm, Row, Rows } from "./ui.tsx";

interface Device {
	id: string;
	name: string;
	createdAt: string;
	lastSeenAt: string;
}

/** Someone's connected launchers. */
export const Launchers = ({
	devices,
	all,
	empty,
	disconnect,
}: {
	devices: Device[];
	/** Says what else is signed out with every launcher */
	all: string;
	empty: ReactNode;
	/** Without an id: every one of them */
	disconnect: (id?: string) => Promise<unknown>;
}) => {
	const [asked, setAsked] = useState<Device | "all">();
	const { busy, error, run } = useAction();
	return (
		<Card
			title="Connected launchers"
			actions={
				<Button variant="ghost" onClick={() => setAsked("all")}>
					Disconnect everything
				</Button>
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
				empty
			)}
			{asked && (
				<Confirm
					title={
						asked === "all"
							? "Disconnect everything?"
							: `Disconnect ${asked.name}?`
					}
					action="Disconnect"
					busy={busy}
					error={error}
					onClose={() => setAsked(undefined)}
					onConfirm={() =>
						run(async () => {
							await disconnect(asked === "all" ? undefined : asked.id);
							setAsked(undefined);
						})
					}
				>
					<p>
						{asked === "all"
							? all
							: "It stops syncing, and the panel it opened is signed out."}{" "}
						Saves and data stay here and on the computers.
					</p>
				</Confirm>
			)}
		</Card>
	);
};
