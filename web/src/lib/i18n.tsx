import { type ReactNode, useEffect } from "react";
import { IntlProvider, useTranslations } from "use-intl";
import en from "../locales/en.json";
import it from "../locales/it.json";
import pl from "../locales/pl.json";
import ru from "../locales/ru.json";

/*
 * The pages someone sees before they are in are in the browser's language, as
 * the launcher that opened them is in the player's. The rest of the panel is
 * only in English so far: wrap it in Localized too once its texts are in the
 * locales.
 */

const MESSAGES = { en, it, pl, ru };
type Locale = keyof typeof MESSAGES;

declare module "use-intl" {
	interface AppConfig {
		Messages: typeof en;
		Locale: Locale;
	}
}

const isLocale = (name: string): name is Locale =>
	Object.hasOwn(MESSAGES, name);

/** The first of the browser's languages that there is. */
export const pickLocale = (languages: readonly string[]): Locale =>
	languages
		.map((language) => language.toLowerCase().split("-")[0] ?? "")
		.find(isLocale) ?? "en";

const InLocale = ({
	locale,
	children,
}: {
	locale: Locale;
	children: ReactNode;
}) => (
	<IntlProvider locale={locale} messages={MESSAGES[locale]}>
		{children}
	</IntlProvider>
);

export const InEnglish = ({ children }: { children: ReactNode }) => (
	<InLocale locale="en">{children}</InLocale>
);

export const Localized = ({ children }: { children: ReactNode }) => {
	const locale = pickLocale(navigator.languages);
	useEffect(() => {
		document.documentElement.lang = locale;
		return () => {
			document.documentElement.lang = "en";
		};
	}, [locale]);
	return <InLocale locale={locale}>{children}</InLocale>;
};

/** Says what went wrong: a RequestError, or anything else thrown. */
export const useErrorText = () => {
	const t = useTranslations("errors");
	return (err: unknown) => {
		const code = (err as { code?: unknown }).code;
		return typeof code === "string" && Object.hasOwn(en.errors, code)
			? t(code as keyof typeof en.errors)
			: t("unknown");
	};
};
