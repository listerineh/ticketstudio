/**
 * Money and dates for the visitor's language. Server and browser format the same way, so
 * hydration never changes a price or a date.
 */

/**
 * Where event times are shown. ticketmesh stores startsAt in UTC and venues carry no time
 * zone yet (B14 adds a venue's location); until then, the platform's home scene is Ecuador.
 */
export const EVENT_TIME_ZONE = 'America/Guayaquil';

/**
 * The app's languages are `en` and `es`; formats follow the home scene. Plain `es` formats
 * dollars the Spanish way ("25 US$"); Ecuador writes "$25", so Spanish formats as `es-EC`.
 */
const REGION: Record<string, string> = { es: 'es-EC', en: 'en-US' };
const intl = (locale: string) => REGION[locale] ?? locale;

export function money(cents: number, currency: string, locale: string): string {
	return new Intl.NumberFormat(intl(locale), {
		style: 'currency',
		currency,
		minimumFractionDigits: cents % 100 === 0 ? 0 : 2
	}).format(cents / 100);
}

/** "Sat, Mar 6, 20:30" / "sáb, 6 mar, 20:30" in the event's time zone. */
export function eventDate(iso: string, locale: string): string {
	return new Intl.DateTimeFormat(intl(locale), {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: EVENT_TIME_ZONE
	}).format(new Date(iso));
}
