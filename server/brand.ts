import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The look of a launcher of another brand: a folder its `yarn cloud-theme`
 * makes, with theme.css, the fonts it uses and the logo.
 */

export interface Brand {
	/** The folder; null is LaunchLeg's own look */
	dir: string | null;
	/** Addresses of its files; the theme is null without one */
	theme: string | null;
	logo: string;
}

export const OWN_LOOK: Brand = { dir: null, theme: null, logo: "/logo.svg" };

const LOGOS = ["logo.svg", "logo.png", "logo.webp"];

/** With a mark of what is in it, so browsers can keep the file until it changes. */
const addressOf = (dir: string, file: string) => {
	const hash = createHash("sha256")
		.update(readFileSync(join(dir, file)))
		.digest("hex");
	return `/brand/${file}?v=${hash.slice(0, 12)}`;
};

export const readBrand = (dir?: string): Brand => {
	if (!dir) return OWN_LOOK;
	const has = (file: string) => existsSync(join(dir, file));
	const logo = LOGOS.find(has);
	const theme = has("theme.css");
	if (!logo && !theme) return OWN_LOOK;
	return {
		dir,
		theme: theme ? addressOf(dir, "theme.css") : null,
		logo: logo ? addressOf(dir, logo) : OWN_LOOK.logo,
	};
};

const escapeHtml = (text: string) =>
	text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** The panel's page under this name and with this look, from the first moment. */
export const brandPage = (html: string, name: string, brand: Brand) =>
	html
		.replace(/<title>.*?<\/title>/s, () => `<title>${escapeHtml(name)}</title>`)
		.replace('href="/logo.svg"', () => `href="${escapeHtml(brand.logo)}"`)
		.replace("</head>", () =>
			brand.theme
				? `<link rel="stylesheet" href="${escapeHtml(brand.theme)}"></head>`
				: "</head>",
		);
