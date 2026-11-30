import type { LayoutServerLoad } from './$types';

// Reads nothing from the URL, so client navigation never re-runs it.
export const load: LayoutServerLoad = ({ locals }) => ({ theme: locals.theme });
