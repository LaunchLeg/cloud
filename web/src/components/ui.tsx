import {
	RiArrowLeftSLine,
	RiCheckLine,
	RiFileCopyLine,
} from "@remixicon/react";
import {
	type ButtonHTMLAttributes,
	type InputHTMLAttributes,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useTranslations } from "use-intl";
import { Link } from "wouter";
import { bytes } from "../lib/format.ts";
import { useErrorText } from "../lib/i18n.tsx";
import { useSite } from "../lib/site.tsx";

// The classes of the launcher's own button: its themes restyle them by name
const VARIANTS = {
	primary:
		"bg-button-primary not-disabled:hover:bg-button-primary-hover text-button-primary-fg not-disabled:hover:text-button-primary-fg-hover border-button-primary-border",
	secondary:
		"bg-button-secondary not-disabled:hover:bg-button-secondary-hover text-button-secondary-fg not-disabled:hover:text-button-secondary-fg-hover border-button-secondary-border",
	danger:
		"bg-button-danger not-disabled:hover:bg-button-danger-hover text-button-danger-fg not-disabled:hover:text-button-danger-fg-hover border-button-danger-border",
	ghost:
		"bg-button-ghost not-disabled:hover:bg-button-ghost-hover text-button-ghost-fg not-disabled:hover:text-button-ghost-fg-hover border-button-ghost-border",
};

/** For a link that looks like one. */
export const buttonStyle = (variant: keyof typeof VARIANTS) =>
	`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-button border-(length:--button-border-width) px-3.5 py-1.5 type-button transition-[color,background-color,border-color,scale] duration-150 ease-out-quint not-disabled:active:scale-97 disabled:opacity-50 [&>svg]:size-4.5 ${VARIANTS[variant]}`;

export const Button = ({
	variant = "secondary",
	className = "",
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: keyof typeof VARIANTS;
}) => (
	<button
		type="button"
		className={`${buttonStyle(variant)} ${className}`}
		{...props}
	/>
);

const inputStyle =
	"h-9 w-full rounded-field border border-line-field bg-well px-3 text-[13px] text-fg transition-colors duration-150 ease-out-quint outline-none placeholder:text-fg-faint hover:border-line-hover focus:border-focus/80 focus-visible:ring-2 focus-visible:ring-focus/30";

export const Field = ({
	label,
	hint,
	trailing,
	...props
}: InputHTMLAttributes<HTMLInputElement> & {
	label: string;
	hint?: ReactNode;
	/** A button beside it */
	trailing?: ReactNode;
}) => {
	const id = useId();
	return (
		<div className="flex flex-col gap-1.5">
			<label htmlFor={id} className="font-medium">
				{label}
			</label>
			<div className="flex gap-2">
				<input
					id={id}
					aria-describedby={hint ? `${id}-hint` : undefined}
					className={inputStyle}
					{...props}
				/>
				{trailing}
			</div>
			{hint && (
				<p id={`${id}-hint`} className="text-fg-subtle">
					{hint}
				</p>
			)}
		</div>
	);
};

/** One of a few, each with what it means. */
export const Choice = ({
	label,
	value,
	onChange,
	options,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { value: string; title: string; text?: string }[];
}) => {
	const name = useId();
	return (
		<fieldset>
			<legend className="mb-1.5 font-medium">{label}</legend>
			<div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
				{options.map((option) => (
					<label
						key={option.value}
						className="flex cursor-pointer gap-3 rounded-field border border-line-field p-3 transition-colors hover:bg-tint has-checked:border-focus has-checked:bg-tint"
					>
						<input
							type="radio"
							name={name}
							value={option.value}
							checked={value === option.value}
							onChange={() => onChange(option.value)}
							className="choice-mark mt-0.5 size-4 shrink-0"
						/>
						<span>
							<span className="block font-medium">{option.title}</span>
							{option.text && (
								<span className="block text-fg-subtle">{option.text}</span>
							)}
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
};

/** A titled card, as the launcher's settings have them. */
export const Card = ({
	title,
	children,
	actions,
}: {
	title?: ReactNode;
	children: ReactNode;
	actions?: ReactNode;
}) => (
	<section className="flex flex-col gap-1.5">
		{(title || actions) && (
			<div className="flex min-h-7 flex-wrap items-end justify-between gap-x-4 gap-y-2 px-0.5 pb-0.5">
				{title && (
					<h2 className="type-label text-[13px] text-fg-subtle">{title}</h2>
				)}
				{actions}
			</div>
		)}
		<div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-(--shadow-card)">
			{children}
		</div>
	</section>
);

/** Rows of a card, with a line between them. */
export const Rows = ({ children }: { children: ReactNode }) => (
	<ul className="-my-3 divide-y divide-line-soft">{children}</ul>
);

export const Row = ({
	title,
	children,
	actions,
}: {
	title: ReactNode;
	children?: ReactNode;
	actions?: ReactNode;
}) => (
	<li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
		<div className="min-w-0 flex-1 basis-60">
			<div className="font-medium wrap-anywhere">{title}</div>
			{children && (
				<div className="text-fg-subtle wrap-anywhere">{children}</div>
			)}
		</div>
		{actions && <div className="flex flex-wrap gap-1">{actions}</div>}
	</li>
);

export const Problem = ({ children }: { children?: ReactNode }) =>
	children ? (
		<p role="alert" className="text-danger-fg">
			{children}
		</p>
	) : null;

/** What a page shows until its data is there. */
export const Waiting = ({ error }: { error?: unknown }) => {
	const t = useTranslations("common");
	const errorText = useErrorText();
	return error ? (
		<Problem>{errorText(error)}</Problem>
	) : (
		<p className="text-fg-subtle">{t("loading")}</p>
	);
};

/** A link to hand to someone, shown once. */
export const LinkToCopy = ({ url, hint }: { url: string; hint: string }) => {
	const t = useTranslations("common");
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-col gap-2 rounded-field border border-line-field bg-well p-3">
			<div className="flex items-start gap-2">
				<code className="min-w-0 flex-1 py-1.5 wrap-anywhere whitespace-pre-wrap text-highlight select-all">
					{url}
				</code>
				<Button
					onClick={async () => {
						await navigator.clipboard.writeText(url);
						setCopied(true);
					}}
				>
					{copied ? <RiCheckLine /> : <RiFileCopyLine />}
					{copied ? t("copied") : t("copy")}
				</Button>
			</div>
			<p className="text-fg-subtle">{hint}</p>
		</div>
	);
};

/** A question before something big. */
export const Confirm = ({
	title,
	children,
	action,
	variant = "danger",
	error,
	busy,
	disabled,
	onConfirm,
	onClose,
}: {
	title: string;
	children: ReactNode;
	action: string;
	/** "primary" for what takes nothing away for good */
	variant?: "danger" | "primary";
	error?: string;
	busy: boolean;
	disabled?: boolean;
	onConfirm: () => void;
	onClose: () => void;
}) => {
	const dialog = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	useEffect(() => {
		dialog.current?.showModal();
	}, []);
	return (
		<dialog
			ref={dialog}
			aria-labelledby={titleId}
			onClose={onClose}
			className="m-auto w-full max-w-md rounded-dialog border border-line-field bg-surface p-4 text-fg shadow-(--shadow-dialog) max-sm:max-w-[calc(100%-2rem)]"
		>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					onConfirm();
				}}
			>
				<h2
					id={titleId}
					className="type-heading text-lg leading-6 text-fg-strong"
				>
					{title}
				</h2>
				<div className="flex flex-col gap-3 text-fg-muted">{children}</div>
				<Problem>{error}</Problem>
				<div className="flex justify-end gap-2">
					<Button variant="ghost" onClick={() => dialog.current?.close()}>
						Cancel
					</Button>
					<Button type="submit" variant={variant} disabled={busy || disabled}>
						{action}
					</Button>
				</div>
			</form>
		</dialog>
	);
};

/** The top of a page: its name, and what can be done with all of it. */
export const PageTitle = ({
	children,
	actions,
	back,
}: {
	children: string;
	actions?: ReactNode;
	/** The page this one is below */
	back?: { to: string; label: string };
}) => {
	const { name } = useSite();
	useEffect(() => {
		document.title = `${children} - ${name}`;
	}, [children, name]);
	return (
		<div className="flex flex-col gap-1">
			{back && (
				<Link
					to={back.to}
					className="flex items-center gap-1 self-start text-fg-muted hover:text-fg"
				>
					<RiArrowLeftSLine className="-ml-1 size-4.5" />
					{back.label}
				</Link>
			)}
			<div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
				<h1 className="wrap-anywhere">{children}</h1>
				{actions && <div className="flex flex-wrap gap-2">{actions}</div>}
			</div>
		</div>
	);
};

export const Badge = ({
	children,
	danger,
}: {
	children: ReactNode;
	danger?: boolean;
}) => (
	<span
		className={`rounded-chip bg-tint-strong px-2 py-0.5 text-xs font-medium ${danger ? "text-danger-fg" : "text-fg-muted"}`}
	>
		{children}
	</span>
);

/** Numbers side by side. */
export const Stats = ({ children }: { children: ReactNode }) => (
	<dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{children}</dl>
);

export const Stat = ({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) => (
	<div className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4 shadow-(--shadow-card)">
		<dt className="text-fg-subtle">{label}</dt>
		<dd className="text-lg font-medium text-fg-strong tabular-nums">
			{children}
		</dd>
	</div>
);

/** How much of the space is taken. */
export const Usage = ({
	label = "Used space",
	used,
	total,
}: {
	label?: string;
	used: number;
	total: number;
}) => {
	const share = Math.min(100, (used / total) * 100);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap justify-between gap-x-4 text-fg-muted">
				<span>{label}</span>
				<span className="tabular-nums">
					{bytes(used)} of {bytes(total)}
				</span>
			</div>
			{/* biome-ignore lint/a11y/useSemanticElements: browsers each draw a meter their own way */}
			<div
				role="meter"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={Math.min(used, total)}
				aria-valuetext={`${bytes(used)} of ${bytes(total)}`}
				className="h-1.5 overflow-hidden rounded-progress bg-track"
			>
				<div
					className={`h-full rounded-progress ${share > 90 ? "bg-danger-400" : "bg-progress"}`}
					style={{ width: `${share}%` }}
				/>
			</div>
		</div>
	);
};
