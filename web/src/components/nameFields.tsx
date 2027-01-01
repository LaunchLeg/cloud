import { useTranslations } from "use-intl";
import { Field } from "./ui.tsx";

export interface Name {
	username: string;
	displayName: string;
}

export const NameFields = ({
	name,
	onChange,
}: {
	name: Name;
	onChange: (name: Name) => void;
}) => {
	const t = useTranslations("name");
	return (
		<>
			<Field
				label={t("username")}
				hint={t("username_hint")}
				value={name.username}
				onChange={(event) =>
					onChange({ ...name, username: event.target.value })
				}
				autoComplete="username"
				autoCapitalize="none"
				spellCheck={false}
				maxLength={20}
				required
			/>
			<Field
				label={t("display_name")}
				value={name.displayName}
				onChange={(event) =>
					onChange({ ...name, displayName: event.target.value })
				}
				autoComplete="nickname"
				maxLength={40}
			/>
		</>
	);
};
