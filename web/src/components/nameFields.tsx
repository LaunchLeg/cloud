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
}) => (
	<>
		<Field
			label="Username"
			hint="3 to 20 letters a-z, digits, hyphens or underscores. You don't sign in with it, and you can change it later."
			value={name.username}
			onChange={(event) => onChange({ ...name, username: event.target.value })}
			autoComplete="username"
			autoCapitalize="none"
			spellCheck={false}
			maxLength={20}
			required
		/>
		<Field
			label="Display name (optional)"
			value={name.displayName}
			onChange={(event) =>
				onChange({ ...name, displayName: event.target.value })
			}
			autoComplete="nickname"
			maxLength={40}
		/>
	</>
);
