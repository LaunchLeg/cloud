import {
	RiArrowRightSLine,
	RiCloseLine,
	RiUserAddLine,
} from "@remixicon/react";
import { useState } from "react";
import { Link } from "wouter";
import {
	Badge,
	Button,
	buttonStyle,
	Card,
	Field,
	PageTitle,
	Problem,
	Row,
	Rows,
	Waiting,
} from "../../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../../lib/api.ts";
import { bytes, date, plural } from "../../lib/format.ts";

const load = async () => {
	const [users, invites, { limits }] = await Promise.all([
		read(api.admin.users.$get()),
		read(api.admin.invites.$get()),
		read(api.admin.settings.$get()),
	]);
	return { users, invites, limits };
};

export const PeoplePage = () => {
	const { data, error, reload } = useLoaded(load);
	const [search, setSearch] = useState("");
	const revoking = useAction();
	if (!data)
		return (
			<>
				<PageTitle>People</PageTitle>
				<Waiting error={error} />
			</>
		);
	const { users, invites, limits } = data;
	const wanted = search.trim().toLowerCase().replace(/^@/, "");
	const shown = users.filter(({ username, displayName }) =>
		`${username}\n${displayName ?? ""}`.toLowerCase().includes(wanted),
	);
	return (
		<>
			<PageTitle
				actions={
					<Link to="/admin/people/new" className={buttonStyle("primary")}>
						<RiUserAddLine />
						Add someone
					</Link>
				}
			>
				People
			</PageTitle>
			<Card title={plural(users.length, "account")}>
				{users.length > 8 && (
					<Field
						label="Find someone"
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
				)}
				{shown.length ? (
					<Rows>
						{shown.map((person) => (
							<li key={person.id}>
								<Link
									to={`/admin/people/${person.id}`}
									className="-mx-2 flex items-center gap-3 rounded-control px-2 py-3 transition-colors hover:bg-tint"
								>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
											{person.displayName ?? `@${person.username}`}
											{person.role === "owner" && <Badge>Owner</Badge>}
											{person.status === "suspended" && (
												<Badge danger>Suspended</Badge>
											)}
										</div>
										<div className="text-fg-subtle wrap-anywhere">
											{[
												person.displayName && `@${person.username}`,
												plural(person.launchers, "launcher"),
												person.lastSeenAt &&
													`last seen ${date(person.lastSeenAt)}`,
											]
												.filter(Boolean)
												.join(", ")}
										</div>
									</div>
									<span className="shrink-0 text-fg-muted tabular-nums">
										{bytes(person.usedBytes)} of{" "}
										{bytes(person.quotaBytes ?? limits.quota)}
									</span>
									<RiArrowRightSLine className="size-5 shrink-0 text-fg-subtle" />
								</Link>
							</li>
						))}
					</Rows>
				) : (
					<p className="text-fg-muted">Nobody here has this name.</p>
				)}
			</Card>
			{invites.length > 0 && (
				<Card title="Open invitations">
					<Rows>
						{invites.map(({ id, note, quotaBytes, expiresAt }) => (
							<Row
								key={id}
								title={note || "No name"}
								actions={
									<Button
										variant="ghost"
										aria-label={`Cancel the invitation: ${note || "no name"}`}
										disabled={revoking.busy}
										onClick={() =>
											revoking.run(async () => {
												await read(
													api.admin.invites[":id"].$delete({ param: { id } }),
												);
												await reload();
											})
										}
									>
										<RiCloseLine />
										Cancel
									</Button>
								}
							>
								Until {date(expiresAt)}
								{quotaBytes !== null && `, with ${bytes(quotaBytes)} of space`}
							</Row>
						))}
					</Rows>
					<Problem>{revoking.error}</Problem>
				</Card>
			)}
		</>
	);
};
