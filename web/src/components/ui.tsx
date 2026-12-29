import { RiCheckLine, RiFileCopyLine } from "@remixicon/react";
import {
	type ButtonHTMLAttributes,
	type InputHTMLAttributes,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";

const VARIANTS = {
	primary: "bg-accent text-white hover:bg-accent-hover",
	secondary: "bg-tint text-fg hover:bg-tint-hover",
	danger: "bg-danger text-white hover:bg-danger-hover",
	ghost: "text-fg-muted hover:bg-tint hover:text-fg",
};

export const Button = ({
	variant = "secondary",
	className = "",
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: keyof typeof VARIANTS;
}) => (
	<button
		type="button"
		className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-control px-3 py-1.5 font-medium transition-colors disabled:opacity-50 [&>svg]:size-4.5 ${VARIANTS[variant]} ${className}`}
		{...props}
	/>
);

const inputStyle =
	"min-h-9 w-full rounded-control border border-line-field bg-well px-3 py-1.5 text-fg placeholder:text-fg-subtle";

export const Field = ({
	label,
	hint,
	...props
}: InputHTMLAttributes<HTMLInputElement> & {
	label: string;
	hint?: ReactNode;
}) => {
	const id = useId();
	return (
		<div className="flex flex-col gap-1.5">
			<label htmlFor={id} className="font-medium">
				{label}
			</label>
			<input
				id={id}
				aria-describedby={hint ? `${id}-hint` : undefined}
				className={inputStyle}
				{...props}
			/>
			{hint && (
				<p id={`${id}-hint`} className="text-fg-subtle">
					{hint}
				</p>
			)}
		</div>
	);
};

export const Card = ({
	title,
	children,
	actions,
}: {
	title?: ReactNode;
	children: ReactNode;
	actions?: ReactNode;
}) => (
	<section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
		{(title || actions) && (
			<div className="flex flex-wrap items-center justify-between gap-3">
				{title && <h2>{title}</h2>}
				{actions}
			</div>
		)}
		{children}
	</section>
);

/** Rows of a card, with a line between them. */
export const Rows = ({ children }: { children: ReactNode }) => (
	<ul className="-my-3 divide-y divide-line">{children}</ul>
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
export const Waiting = ({ error }: { error?: unknown }) =>
	error ? (
		<Problem>{(error as Error).message}</Problem>
	) : (
		<p className="text-fg-subtle">Loading...</p>
	);

/** A link to hand to someone, shown once. */
export const LinkToCopy = ({ url, hint }: { url: string; hint: string }) => {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-col gap-2 rounded-control border border-line-field bg-well p-3">
			<div className="flex items-start gap-2">
				<code className="min-w-0 flex-1 py-1.5 break-all text-highlight select-all">
					{url}
				</code>
				<Button
					onClick={async () => {
						await navigator.clipboard.writeText(url);
						setCopied(true);
					}}
				>
					{copied ? <RiCheckLine /> : <RiFileCopyLine />}
					{copied ? "Copied" : "Copy"}
				</Button>
			</div>
			<p className="text-fg-subtle">{hint}</p>
		</div>
	);
};

/** A question before something that can't be undone. */
export const Confirm = ({
	title,
	children,
	action,
	error,
	busy,
	disabled,
	onConfirm,
	onClose,
}: {
	title: string;
	children: ReactNode;
	action: string;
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
			className="m-auto w-full max-w-md rounded-card border border-line-field bg-raised p-5 text-fg backdrop:bg-black/60 max-sm:max-w-[calc(100%-2rem)]"
		>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					onConfirm();
				}}
			>
				<h2 id={titleId}>{title}</h2>
				<div className="flex flex-col gap-3 text-fg-muted">{children}</div>
				<Problem>{error}</Problem>
				<div className="flex justify-end gap-2">
					<Button variant="ghost" onClick={() => dialog.current?.close()}>
						Cancel
					</Button>
					<Button type="submit" variant="danger" disabled={busy || disabled}>
						{action}
					</Button>
				</div>
			</form>
		</dialog>
	);
};
