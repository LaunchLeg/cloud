export const bytes = (size: number) => {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let unit = 0;
	let value = size;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return `${value.toLocaleString(undefined, { maximumFractionDigits: value < 10 && unit ? 1 : 0 })} ${units[unit]}`;
};

export const date = (at: string | number) =>
	new Date(at).toLocaleString(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});

export const plural = (count: number, one: string) =>
	`${count} ${one}${count === 1 ? "" : "s"}`;

const MB = 1024 * 1024;

/** For a field: empty when there is no limit of its own. */
export const inMb = (size: number | null) =>
	size === null ? "" : String(Math.round(size / MB));
export const inGb = (size: number | null) =>
	size === null ? "" : String(Math.round((size / MB / 1024) * 100) / 100);

/** What a field in GB says, in MB; null when it is empty. */
export const mbOf = (gb: string) =>
	gb ? Math.max(1, Math.round(Number(gb) * 1024)) : null;
