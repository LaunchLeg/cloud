import {
	RiComputerLine,
	RiGroupLine,
	RiLogoutBoxRLine,
	RiSave3Line,
	RiUserLine,
} from "@remixicon/react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { api, read, useAction } from "../lib/api.ts";
import { useMe } from "../lib/session.tsx";
import { Button, Problem } from "./ui.tsx";

const PAGES = [
	{ to: "/", label: "Devices", icon: RiComputerLine },
	{ to: "/saves", label: "Saves", icon: RiSave3Line },
	{ to: "/account", label: "Account", icon: RiUserLine },
	{ to: "/people", label: "People", icon: RiGroupLine, owner: true },
];

const Brand = () => (
	<span className="flex items-center gap-2.5 text-base font-medium">
		<img src="/logo.svg" alt="" className="size-7" />
		LaunchLeg Cloud
	</span>
);

/** The pages of someone signed in. */
export const Shell = ({ children }: { children: ReactNode }) => {
	const { me, refresh } = useMe();
	const [location] = useLocation();
	const { busy, error, run } = useAction();
	return (
		<div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<Brand />
				<div className="flex items-center gap-2 text-fg-muted">
					@{me.username}
					<Button
						variant="ghost"
						disabled={busy}
						onClick={() =>
							run(async () => {
								await read(api.logout.$post());
								await refresh();
							})
						}
					>
						<RiLogoutBoxRLine />
						Sign out
					</Button>
				</div>
			</header>
			<Problem>{error}</Problem>
			<nav aria-label="Pages" className="flex flex-wrap gap-1">
				{PAGES.filter(({ owner }) => !owner || me.role === "owner").map(
					({ to, label, icon: Icon }) => (
						<Link
							key={to}
							to={to}
							aria-current={location === to ? "page" : undefined}
							className="flex min-h-9 items-center gap-2 rounded-control px-3 font-medium text-fg-muted transition-colors hover:bg-tint hover:text-fg aria-[current]:bg-tint-hover aria-[current]:text-fg"
						>
							<Icon className="size-4.5" />
							{label}
						</Link>
					),
				)}
			</nav>
			<main className="flex flex-col gap-6">{children}</main>
		</div>
	);
};

/** One card in the middle: signing in, connecting. */
export const Centered = ({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) => (
	<div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-8">
		<Brand />
		<main className="flex flex-col gap-4 rounded-card border border-line bg-surface p-6">
			<h1>{title}</h1>
			{children}
		</main>
	</div>
);
