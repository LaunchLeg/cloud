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
