/**
 * The shell's fixed labels (the header's menu, the theme switch, the footer), rendered by the root
 * layout's server load and passed down as plain strings. Every message the root layout's
 * JavaScript carries is paid for by every route's budget, in both languages; these never change
 * on the client (a language switch reloads the page), so they need not ship (desktop pass a5).
 */
export interface ShellLabels {
	menu: string;
	close: string;
	account: string;
	boxOffice: string;
	business: string;
	back: string;
	language: string;
	theme: string;
	light: string;
	dark: string;
	system: string;
	login: string;
	logout: string;
	builtBy: string;
	poweredBy: string;
}
