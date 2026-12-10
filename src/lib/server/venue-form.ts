/**
 * What the venue pages post (F3 c5): the details as plain fields, the layouts and the version
 * as hidden JSON the block editor keeps current. Read here, checked against C10's own schema,
 * so a post the editor would never send is refused before the gateway.
 */
import { z } from 'zod';
import { VenueInput, type VenueLayout } from '#lib/api/schemas.js';

/** Fields the page marks: the details by name, a layout problem as `layouts`. */
export type VenueFormField = 'name' | 'address' | 'city' | 'layouts';

export type VenueFormValues = { name: string; address: string; city: string };

export type VenueFormResult =
	| { ok: true; venue: VenueInput; version: number | null }
	| { ok: false; fields: VenueFormField[]; values: VenueFormValues };

/** What a refused save gives the page; `values` lets a page without JavaScript keep what was typed. */
export type VenueFailure =
	| { failure: 'invalid'; fields: VenueFormField[]; values?: VenueFormValues }
	| { failure: 'conflict' }
	| { failure: 'unavailable' };

export const invalid = (fields: VenueFormField[], values?: VenueFormValues): VenueFailure => ({
	failure: 'invalid',
	fields,
	...(values ? { values } : {})
});

const json = (text: string | undefined): unknown => {
	if (!text) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

const Version = z.coerce.number().int().min(1);

export function readVenueForm(form: FormData): VenueFormResult {
	const text = (key: string) => form.get(key)?.toString() ?? '';
	const values = { name: text('name'), address: text('address'), city: text('city') };
	const coordinates = json(text('coordinates'));
	const candidate = {
		...values,
		...(coordinates ? { coordinates } : {}),
		layouts: json(text('layouts'))
	};
	const parsed = VenueInput.safeParse(candidate);
	if (!parsed.success) {
		const fields = new Set<VenueFormField>();
		for (const issue of parsed.error.issues) {
			const head = issue.path[0];
			if (head === 'name' || head === 'address' || head === 'city') fields.add(head);
			else fields.add('layouts');
		}
		return { ok: false, fields: [...fields], values };
	}
	const version = form.has('version') ? Version.safeParse(text('version')) : null;
	if (version && !version.success) return { ok: false, fields: ['layouts'], values };
	return { ok: true, venue: parsed.data, version: version ? version.data : null };
}

/** A new venue's first layout: one seated section to start from, in the visitor's language. */
export function firstLayout(name: string, section: string): VenueLayout {
	const rows = 'ABCDE'.split('').map((label) => ({ label, seats: 10 }));
	return { id: 'main', name, blocks: [{ kind: 'seated', id: 'section', name: section, rows }] };
}
