import {
	RiArrowLeftLine,
	RiLogoutBoxRLine,
	RiServerLine,
	RiUserFill,
	RiUserLine,
} from "@remixicon/react";
import { type ReactNode, useEffect } from "react";
import { useTranslations } from "use-intl";
import { Link, useLocation } from "wouter";
import { api, read, useAction } from "../lib/api.ts";
import {
	ADMIN_PAGES,
	isAdminPage,
	isCurrent,
	MY_PAGES,
	type NavPage,
} from "../lib/nav.ts";
import { useMe } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";
import { Button, Problem, Usage } from "./ui.tsx";

const Brand = () => {
	const { name, logo } = useSite();
	return (
		<span className="flex min-w-0 items-center gap-2.5 type-heading text-base text-fg-strong">
			<img src={logo} alt="" className="size-7 rounded-logo object-contain" />
			<span className="min-w-0 wrap-anywhere">{name}</span>
		</span>
	);
};

/** What the owner has people agree to. */
const LegalLinks = () => {
	const t = useTranslations("legal");
	const { privacyUrl, termsUrl } = useSite();
	const links = [
		{ url: termsUrl, label: t("terms") },
		{ url: privacyUrl, label: t("privacy") },
	];
	if (!termsUrl && !privacyUrl) return null;
	return (
		<footer className="flex justify-center gap-4 text-xs text-fg-subtle">
			{links.map(
				({ url, label }) =>
					url && (
						<a
							key={label}
							href={url}
							target="_blank"
							rel="noreferrer"
							className="underline hover:text-fg"
						>
							{label}
						</a>
					),
			)}
		</footer>
	);
};

// A row of the sidebar, as the launcher's own
const row =
	"relative flex min-h-10 items-center gap-3 rounded-nav-item px-2.5 font-medium transition-colors duration-150 ease-out-quint";
const rowState = (active: boolean) =>
	active
		? "bg-nav-active text-fg-strong before:absolute before:inset-y-3 before:-left-2 before:w-0.5 before:rounded-r-nav-marker before:bg-nav-marker"
		: "text-fg-subtle hover:bg-nav-hover hover:text-fg-soft";

const NavRow = ({ page, active }: { page: NavPage; active: boolean }) => {
	const Icon = active ? page.activeIcon : page.icon;
	return (
		<Link
			to={page.to}
			aria-current={active ? "page" : undefined}
			className={`${row} ${rowState(active)}`}
		>
			<Icon className="size-4.5 shrink-0" />
			{page.label}
		</Link>
	);
};

/** Who is signed in, which opens their account, and the way out. */
const Me = ({ active }: { active: boolean }) => {
	const { me, refresh } = useMe();
	const { busy, error, run } = useAction();
	const name = me.displayName ?? me.username;
	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center gap-1">
				<Link
					to="/account"
					title="Account"
					aria-current={active ? "page" : undefined}
					className={`${row} min-h-12 min-w-0 flex-1 ${rowState(active)}`}
				>
					<span
						aria-hidden
						className="flex size-8 shrink-0 items-center justify-center rounded-dot bg-accent-500 text-on-accent uppercase"
					>
						{[...name][0]}
					</span>
					<span className="min-w-0">
						<span className="block truncate text-fg">{name}</span>
						<span className="block truncate text-xs font-normal text-fg-subtle">
							@{me.username}
						</span>
					</span>
				</Link>
				<Button
					variant="ghost"
					className="px-2.5"
					aria-label="Sign out"
					title="Sign out"
					disabled={busy}
					onClick={() =>
						run(async () => {
							await read(api.logout.$post());
							await refresh();
						})
					}
				>
					<RiLogoutBoxRLine />
				</Button>
			</div>
			<Problem>{error}</Problem>
		</div>
	);
};

const Sidebar = ({ location }: { location: string }) => {
	const { me } = useMe();
	const inAdmin = isAdminPage(location);
	return (
		<aside className="sticky top-0 flex h-dvh flex-col gap-4 overflow-y-auto border-line border-r bg-sidebar p-2 max-lg:hidden">
			{inAdmin ? (
				<Link
					to="/"
					className="flex min-h-12 items-center gap-3 rounded-nav-item px-2.5 transition-colors hover:bg-nav-hover"
				>
					<RiArrowLeftLine className="size-4.5 shrink-0 text-fg-subtle" />
					<span>
						<span className="block text-base font-medium">Server</span>
						<span className="block text-xs text-fg-subtle">
							Back to my cloud
						</span>
					</span>
				</Link>
			) : (
				<div className="flex min-h-12 items-center px-1.5">
					<Brand />
				</div>
			)}
			<nav
				aria-label={inAdmin ? "Server" : "My cloud"}
				className="flex flex-1 flex-col gap-0.5"
			>
				{(inAdmin ? ADMIN_PAGES : MY_PAGES).map((page) => (
					<NavRow
						key={page.to}
						page={page}
						active={isCurrent(page.to, location)}
					/>
				))}
			</nav>
			{!inAdmin && (
				<Link
					to="/saves"
					className="rounded-nav-item px-2.5 py-2 text-xs transition-colors hover:bg-nav-hover"
				>
					<Usage
						label="Space"
						used={me.storage.usedBytes}
						total={me.storage.quotaBytes}
					/>
				</Link>
			)}
			<div className="flex flex-col gap-1 border-line border-t pt-2">
				{!inAdmin && me.role === "owner" && (
					<Link to="/admin" className={`${row} ${rowState(false)}`}>
						<RiServerLine className="size-4.5 shrink-0" />
						Manage the server
					</Link>
				)}
				<Me active={location === "/account"} />
			</div>
		</aside>
	);
};

const ACCOUNT: NavPage = {
	to: "/account",
	label: "Account",
	icon: RiUserLine,
	activeIcon: RiUserFill,
};
const SERVER: NavPage = {
	to: "/admin",
	label: "Server",
	icon: RiServerLine,
	activeIcon: RiServerLine,
};
const BACK: NavPage = {
	to: "/",
	label: "My cloud",
	icon: RiArrowLeftLine,
	activeIcon: RiArrowLeftLine,
};

/** At the bottom of a phone's screen, in reach of a thumb. */
const TabBar = ({ location }: { location: string }) => {
	const { me } = useMe();
	const pages = isAdminPage(location)
		? [BACK, ...ADMIN_PAGES]
		: [...MY_PAGES, ACCOUNT, ...(me.role === "owner" ? [SERVER] : [])];
	return (
		<nav
			aria-label="Pages"
			className="fixed inset-x-0 bottom-0 z-10 flex border-line border-t bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
		>
			{pages.map(({ to, label, icon, activeIcon }) => {
				const active = isCurrent(to, location);
				const Icon = active ? activeIcon : icon;
				return (
					<Link
						key={to}
						to={to}
						aria-current={active ? "page" : undefined}
						className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 py-2.5 text-xs font-medium transition-colors ${active ? "text-highlight" : "text-fg-subtle"}`}
					>
						<Icon className="size-5" />
						<span className="max-w-full truncate">{label}</span>
					</Link>
				);
			})}
		</nav>
	);
};

/** The pages of someone signed in: their own side, and the owner's. */
export const Shell = ({ children }: { children: ReactNode }) => {
	const [location] = useLocation();
	// biome-ignore lint/correctness/useExhaustiveDependencies: for each page
	useEffect(() => {
		// In braces: it may return a promise, which React would take for a clean-up
		window.scrollTo(0, 0);
	}, [location]);
	return (
		<div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
			<Sidebar location={location} />
			<main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 pt-6 pb-28 lg:px-8 lg:py-8">
				{children}
			</main>
			<TabBar location={location} />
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
		<main className="flex flex-col gap-4 rounded-dialog border border-line bg-surface p-5 shadow-(--shadow-dialog)">
			<h1>{title}</h1>
			{children}
		</main>
		<LegalLinks />
	</div>
);
