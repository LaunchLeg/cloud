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

export const plural = (count: number, one: string, many = `${one}s`) =>
	`${count} ${count === 1 ? one : many}`;

/** Time played: "12 h", or minutes when it is less than one. */
export const played = (seconds: number) =>
	seconds < 3600
		? `${Math.ceil(seconds / 60)} min`
		: `${(seconds / 3600).toLocaleString(undefined, { maximumFractionDigits: seconds < 36_000 ? 1 : 0 })} h`;

const MB = 1024 * 1024;

/** For a field: empty when there is no limit of its own. */
export const inMb = (size: number | null) =>
	size === null ? "" : String(Math.round(size / MB));
export const inGb = (size: number | null) =>
	size === null ? "" : String(Math.round((size / MB / 1024) * 100) / 100);

/** What a field in GB says, in MB; null when it is empty. */
export const mbOf = (gb: string) =>
	gb ? Math.max(1, Math.round(Number(gb) * 1024)) : null;
