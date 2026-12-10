/**
 * Event field limits the pages show and the BFF checks. Kept apart from the zod schemas so a
 * page that only needs the numbers does not ship zod to the browser.
 */

/** An event's description: plain text, optional (C1, C11; F3 slice d). */
export const EVENT_DESCRIPTION_MAX = 2000;

/** An event's name, as the wizard takes it. */
export const EVENT_NAME_MAX = 200;
