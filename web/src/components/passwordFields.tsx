import { RiEyeLine, RiEyeOffLine, RiRefreshLine } from "@remixicon/react";
import { type InputHTMLAttributes, type ReactNode, useState } from "react";
import { useTranslations } from "use-intl";
import { Button, Choice, Field } from "./ui.tsx";

/** A new password, which can be looked at instead of typed twice. */
export const NewPasswordField = ({
	hint,
	...props
}: InputHTMLAttributes<HTMLInputElement> & {
	label: string;
	hint?: ReactNode;
}) => {
	const t = useTranslations("password");
	const [shown, setShown] = useState(false);
	return (
		<Field
			hint={hint ?? t("length")}
			type={shown ? "text" : "password"}
			autoComplete="new-password"
			spellCheck={false}
			minLength={10}
			maxLength={200}
			trailing={
				<Button
					aria-label={shown ? t("hide") : t("show")}
					aria-pressed={shown}
					onClick={() => setShown(!shown)}
				>
					{shown ? <RiEyeOffLine /> : <RiEyeLine />}
				</Button>
			}
			{...props}
		/>
	);
};

// Without letters and digits that look alike when read out or copied by hand
const LETTERS = "23456789abcdefghijkmnpqrstuvwxyz";

/** 80 random bits, in groups that are easy to type. */
export const generatePassword = () => {
	const letters = Array.from(
		crypto.getRandomValues(new Uint8Array(16)),
		(byte) => LETTERS[byte % 32],
	).join("");
	return letters.match(/.{4}/g)?.join("-") ?? letters;
};

export interface GivenPassword {
	password: string;
	temporary: boolean;
}

/** A password the owner gives someone: seen, since it has to be passed on. */
export const GivenPasswordFields = ({
	value,
	onChange,
}: {
	value: GivenPassword;
	onChange: (value: GivenPassword) => void;
}) => (
	<>
		<Field
			label="Password"
			hint="At least 10 characters. You pass it on yourself; it isn't shown again."
			value={value.password}
			onChange={(event) => onChange({ ...value, password: event.target.value })}
			autoComplete="off"
			autoCapitalize="none"
			spellCheck={false}
			minLength={10}
			maxLength={200}
			required
			trailing={
				<Button
					onClick={() => onChange({ ...value, password: generatePassword() })}
				>
					<RiRefreshLine />
					New one
				</Button>
			}
		/>
		<Choice
			label="After signing in with it"
			value={value.temporary ? "temporary" : "lasting"}
			onChange={(kind) =>
				onChange({ ...value, temporary: kind === "temporary" })
			}
			options={[
				{
					value: "temporary",
					title: "They choose their own",
					text: "Nothing else works until they do. Unused, it stops working after 7 days.",
				},
				{
					value: "lasting",
					title: "They keep it",
					text: "You know their password until they change it.",
				},
			]}
		/>
	</>
);
