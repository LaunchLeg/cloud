import {
	RiComputerFill,
	RiComputerLine,
	RiDashboardFill,
	RiDashboardLine,
	RiGamepadFill,
	RiGamepadLine,
	RiGroupFill,
	RiGroupLine,
	RiHomeFill,
	RiHomeLine,
	RiSave3Fill,
	RiSave3Line,
	RiSettings3Fill,
	RiSettings3Line,
} from "@remixicon/react";

export interface NavPage {
	to: string;
	label: string;
	icon: typeof RiHomeLine;
	/** The same one filled, for the page that is open */
	activeIcon: typeof RiHomeLine;
}

/*
 * The panel's two sides, each with a sidebar of its own. A new page is a line
 * here and a route in main.tsx.
 */

export const MY_PAGES: NavPage[] = [
	{ to: "/", label: "Overview", icon: RiHomeLine, activeIcon: RiHomeFill },
	{ to: "/saves", label: "Saves", icon: RiSave3Line, activeIcon: RiSave3Fill },
	{
		to: "/library",
		label: "Library",
		icon: RiGamepadLine,
		activeIcon: RiGamepadFill,
	},
	{
		to: "/devices",
		label: "Devices",
		icon: RiComputerLine,
		activeIcon: RiComputerFill,
	},
];

export const ADMIN_PAGES: NavPage[] = [
	{
		to: "/admin",
		label: "Overview",
		icon: RiDashboardLine,
		activeIcon: RiDashboardFill,
	},
	{
		to: "/admin/people",
		label: "People",
		icon: RiGroupLine,
		activeIcon: RiGroupFill,
	},
	{
		to: "/admin/settings",
		label: "Settings",
		icon: RiSettings3Line,
		activeIcon: RiSettings3Fill,
	},
];

export const isAdminPage = (location: string) =>
	location === "/admin" || location.startsWith("/admin/");

/** Pages below another one belong to it, but every page is below a front page. */
export const isCurrent = (to: string, location: string) =>
	location === to ||
	(to !== "/" && to !== "/admin" && location.startsWith(`${to}/`));
