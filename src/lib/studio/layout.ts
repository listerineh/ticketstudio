/**
 * The block editor's rules (T3, F3 task c3), as pure functions over a venue's saved layout (C10).
 *
 * The editor only calls these: each takes a layout and returns a new one, never changing its
 * argument, so the preview, undo and the save all read plain data. Seat numbers never change
 * (a removed seat is skipped, an aisle is a gap after a seat), as catalog and inventory number
 * them. `validateLayout` says what is wrong in codes the page turns into words, in either
 * language; a layout without issues is one catalog accepts.
 */
import type { VenueBlock, VenueLayout } from '#lib/api/schemas.js';

type SeatedBlock = Extract<VenueBlock, { kind: 'seated' }>;
type StandingBlock = Extract<VenueBlock, { kind: 'standing' }>;
type SeatedRow = SeatedBlock['rows'][number];

/** catalog's bounds (C10), so a layout the editor allows is one catalog accepts. */
export const LIMITS = {
	blocks: 50,
	rows: 100,
	seatsPerRow: 200,
	capacity: 100_000,
	name: 80,
	gaps: 50,
	removed: 200
} as const;

const ID_MAX = 32;

/** A block's id from its name: lowercase ASCII, digits and dashes ("Balcón 2" → "balcon-2"). */
export function idFrom(name: string): string {
	const base = name
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, ID_MAX)
		.replace(/-+$/, '');
	return base || 'block';
}

/** `base`, or `base-2`, `base-3`… the first that no block of the layout has. */
function uniqueId(base: string, layout: VenueLayout): string {
	const taken = new Set(layout.blocks.map((b) => b.id));
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const suffix = `-${n}`;
		const id = `${base.slice(0, ID_MAX - suffix.length).replace(/-+$/, '')}${suffix}`;
		if (!taken.has(id)) return id;
	}
}

/** `name`, or `name 2`, `name 3`… the first no block has (names compare without case). */
function uniqueName(name: string, layout: VenueLayout): string {
	const base = name.trim().slice(0, LIMITS.name) || 'Block';
	const taken = new Set(layout.blocks.map((b) => b.name.trim().toLocaleLowerCase()));
	if (!taken.has(base.toLocaleLowerCase())) return base;
	for (let n = 2; ; n++) {
		const suffix = ` ${n}`;
		const candidate = `${base.slice(0, LIMITS.name - suffix.length).trimEnd()}${suffix}`;
		if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
	}
}

/** Row labels as a hall prints them: A…Z, then AA, AB… */
export function rowLabel(index: number): string {
	let label = '';
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
		label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
	return label;
}

const clamp = (n: number, min: number, max: number) =>
	Math.min(max, Math.max(min, Math.trunc(Number.isFinite(n) ? n : min)));

const rows = (count: number, seats: number): SeatedRow[] =>
	Array.from({ length: count }, (_, i) => ({ label: rowLabel(i), seats }));

const nextLabel = (taken: SeatedRow[]) => {
	const labels = new Set(taken.map((r) => r.label));
	for (let i = 0; ; i++) if (!labels.has(rowLabel(i))) return rowLabel(i);
};

function withBlock(layout: VenueLayout, block: VenueBlock): VenueLayout {
	if (layout.blocks.length >= LIMITS.blocks) return layout;
	return { ...layout, blocks: [...layout.blocks, block] };
}

/**
 * A new seated block at the end: `size.rows` rows of `size.seats` seats, labelled A, B, C…
 * A name another block has gets a number ("Platea 2"), so the buyer never sees two "Platea".
 */
export function addSeated(
	layout: VenueLayout,
	name: string,
	size: { rows: number; seats: number } = { rows: 5, seats: 10 }
): VenueLayout {
	return withBlock(layout, {
		kind: 'seated',
		id: uniqueId(idFrom(name), layout),
		name: uniqueName(name, layout),
		rows: rows(clamp(size.rows, 1, LIMITS.rows), clamp(size.seats, 1, LIMITS.seatsPerRow))
	});
}

/** A new standing zone at the end. */
export function addStanding(layout: VenueLayout, name: string, capacity = 100): VenueLayout {
	return withBlock(layout, {
		kind: 'standing',
		id: uniqueId(idFrom(name), layout),
		name: uniqueName(name, layout),
		capacity: clamp(capacity, 1, LIMITS.capacity)
	});
}

function change(layout: VenueLayout, id: string, edit: (b: VenueBlock) => VenueBlock): VenueLayout {
	let changed = false;
	const blocks = layout.blocks.map((b) => {
		if (b.id !== id) return b;
		const next = edit(b);
		changed ||= next !== b;
		return next;
	});
	return changed ? { ...layout, blocks } : layout;
}

function seated(layout: VenueLayout, id: string, edit: (b: SeatedBlock) => SeatedBlock) {
	return change(layout, id, (b) => (b.kind === 'seated' ? edit(b) : b));
}

/** A new name; the id stays, so a layout already copied into an event still matches. */
export function renameBlock(layout: VenueLayout, id: string, name: string): VenueLayout {
	return change(layout, id, (b) => (b.name === name ? b : { ...b, name }));
}

/** A standing zone's capacity, within 1 and catalog's limit. */
export function setCapacity(layout: VenueLayout, id: string, capacity: number): VenueLayout {
	const value = clamp(capacity, 1, LIMITS.capacity);
	return change(layout, id, (b) =>
		b.kind === 'standing' && b.capacity !== value ? ({ ...b, capacity: value } as StandingBlock) : b
	);
}

/** A row's seats changed: aisles and removed seats past the new end go, and a seat stays. */
function resize(row: SeatedRow, seats: number): SeatedRow {
	const gaps = (row.gaps ?? []).filter((n) => n < seats);
	let removed = (row.removed ?? []).filter((n) => n <= seats);
	if (removed.length >= seats) removed = [];
	const next: SeatedRow = { label: row.label, seats };
	if (gaps.length) next.gaps = gaps;
	if (removed.length) next.removed = removed;
	return next;
}

/**
 * How many rows a seated block has: rows past the count go from the back; new rows are added
 * at the back with `seats` seats (the last row's count when not given).
 */
export function setRowCount(layout: VenueLayout, id: string, count: number, seats?: number) {
	const target = clamp(count, 1, LIMITS.rows);
	return seated(layout, id, (b) => {
		if (target === b.rows.length) return b;
		if (target < b.rows.length) return { ...b, rows: b.rows.slice(0, target) };
		const size = clamp(seats ?? b.rows[b.rows.length - 1].seats, 1, LIMITS.seatsPerRow);
		const next = [...b.rows];
		while (next.length < target) next.push({ label: nextLabel(next), seats: size });
		return { ...b, rows: next };
	});
}

/** One row's seats, or every row's when `row` is `'all'`. */
export function setSeats(
	layout: VenueLayout,
	id: string,
	row: number | 'all',
	seats: number
): VenueLayout {
	const size = clamp(seats, 1, LIMITS.seatsPerRow);
	return seated(layout, id, (b) => {
		if (!b.rows.some((r, i) => (row === 'all' || i === row) && r.seats !== size)) return b;
		return {
			...b,
			rows: b.rows.map((r, i) => (row === 'all' || i === row ? resize(r, size) : r))
		};
	});
}

/** A row's label, as the hall prints it; a label another row of the block has is refused. */
export function setRowLabel(layout: VenueLayout, id: string, row: number, label: string) {
	const value = label.trim().slice(0, 8);
	return seated(layout, id, (b) => {
		const current = b.rows[row];
		if (!current || !value || current.label === value) return b;
		if (b.rows.some((r, i) => i !== row && r.label === value)) return b;
		return { ...b, rows: b.rows.map((r, i) => (i === row ? { ...r, label: value } : r)) };
	});
}

const toggle = (list: number[] | undefined, n: number) => {
	const next = list?.includes(n) ? list.filter((x) => x !== n) : [...(list ?? []), n];
	return next.sort((a, b) => a - b);
};

/** An aisle after seat `after` of a row, or none if there was one. Not after the last seat. */
export function toggleAisle(layout: VenueLayout, id: string, row: number, after: number) {
	return seated(layout, id, (b) => {
		const r = b.rows[row];
		if (!r || after < 1 || after >= r.seats) return b;
		const gaps = toggle(r.gaps, after);
		if (gaps.length > LIMITS.gaps) return b;
		const { gaps: _, ...rest } = r;
		const next: SeatedRow = gaps.length ? { ...rest, gaps } : rest;
		return { ...b, rows: b.rows.map((x, i) => (i === row ? next : x)) };
	});
}

/**
 * A seat that does not exist (a pillar, a sound desk), or back again. The others keep their
 * numbers; the last seat of a row cannot go.
 */
export function toggleRemoved(layout: VenueLayout, id: string, row: number, seat: number) {
	return seated(layout, id, (b) => {
		const r = b.rows[row];
		if (!r || seat < 1 || seat > r.seats) return b;
		const removed = toggle(r.removed, seat);
		if (removed.length >= r.seats || removed.length > LIMITS.removed) return b;
		const { removed: _, ...rest } = r;
		const next: SeatedRow = removed.length ? { ...rest, removed } : rest;
		return { ...b, rows: b.rows.map((x, i) => (i === row ? next : x)) };
	});
}

/**
 * A row's aisles from a typed list ("6, 12"): numbers after a seat before the last, each once.
 * Anything else in the list is left out, so the field can be read back as the row now is.
 */
export function setAisles(layout: VenueLayout, id: string, row: number, after: number[]) {
	return seated(layout, id, (b) => {
		const r = b.rows[row];
		if (!r) return b;
		const gaps = [...new Set(after.filter((n) => Number.isInteger(n) && n >= 1 && n < r.seats))]
			.sort((x, y) => x - y)
			.slice(0, LIMITS.gaps);
		if (same(gaps, r.gaps)) return b;
		const { gaps: _, ...rest } = r;
		const next: SeatedRow = gaps.length ? { ...rest, gaps } : rest;
		return { ...b, rows: b.rows.map((x, i) => (i === row ? next : x)) };
	});
}

/** A row's removed seats from a typed list ("1, 12"): seats of the row, one of them left. */
export function setRemoved(layout: VenueLayout, id: string, row: number, seats: number[]) {
	return seated(layout, id, (b) => {
		const r = b.rows[row];
		if (!r) return b;
		let removed = [...new Set(seats.filter((n) => Number.isInteger(n) && n >= 1 && n <= r.seats))]
			.sort((x, y) => x - y)
			.slice(0, LIMITS.removed);
		if (removed.length >= r.seats) removed = removed.slice(0, r.seats - 1);
		if (same(removed, r.removed)) return b;
		const { removed: _, ...rest } = r;
		const next: SeatedRow = removed.length ? { ...rest, removed } : rest;
		return { ...b, rows: b.rows.map((x, i) => (i === row ? next : x)) };
	});
}

const same = (a: number[], b: number[] | undefined) =>
	a.length === (b?.length ?? 0) && a.every((n, i) => n === b?.[i]);

/** Seat numbers from what a person types: "6, 12", "6 12" or "6;12". */
export const numbersIn = (text: string): number[] =>
	text
		.split(/[^0-9]+/)
		.filter(Boolean)
		.map(Number);

/** One place up or down the list (the order the plan and the buyer's list show). */
export function moveBlock(layout: VenueLayout, id: string, direction: 'up' | 'down'): VenueLayout {
	const from = layout.blocks.findIndex((b) => b.id === id);
	const to = from + (direction === 'up' ? -1 : 1);
	if (from < 0 || to < 0 || to >= layout.blocks.length) return layout;
	const blocks = [...layout.blocks];
	[blocks[from], blocks[to]] = [blocks[to], blocks[from]];
	return { ...layout, blocks };
}

export function removeBlock(layout: VenueLayout, id: string): VenueLayout {
	const blocks = layout.blocks.filter((b) => b.id !== id);
	return blocks.length === layout.blocks.length ? layout : { ...layout, blocks };
}

/** Places a block offers: seats that exist, or a zone's capacity. */
export function placesOf(block: VenueBlock): number {
	if (block.kind === 'standing') return block.capacity;
	return block.rows.reduce((n, r) => n + r.seats - new Set(r.removed ?? []).size, 0);
}

/** Places the whole layout offers, as catalog counts an event's capacity. */
export const capacityOf = (layout: VenueLayout): number =>
	layout.blocks.reduce((n, b) => n + placesOf(b), 0);

export type LayoutIssueCode =
	| 'no_blocks'
	| 'too_many_blocks'
	| 'name_required'
	| 'name_too_long'
	| 'name_taken'
	| 'id_taken'
	| 'rows_range'
	| 'seats_range'
	| 'capacity_range'
	| 'row_label_taken'
	| 'aisle_after_last'
	| 'removed_outside'
	| 'row_empty';

export interface LayoutIssue {
	/** Where, as catalog's 400 names it inside a layout: `blocks.1.rows.0.gaps`. */
	path: string;
	code: LayoutIssueCode;
}

/**
 * What stops this layout from being saved, in codes the page words in either language; none
 * means catalog accepts it. Block names are unique too, so the buyer never sees two "Platea".
 */
export function validateLayout(layout: VenueLayout): LayoutIssue[] {
	const issues: LayoutIssue[] = [];
	const add = (path: string, code: LayoutIssueCode) => issues.push({ path, code });
	if (layout.blocks.length === 0) add('blocks', 'no_blocks');
	if (layout.blocks.length > LIMITS.blocks) add('blocks', 'too_many_blocks');
	const names = new Set<string>();
	const ids = new Set<string>();
	layout.blocks.forEach((b, i) => {
		const at = `blocks.${i}`;
		const name = b.name.trim();
		if (!name) add(`${at}.name`, 'name_required');
		else if (name.length > LIMITS.name) add(`${at}.name`, 'name_too_long');
		else if (names.has(name.toLocaleLowerCase())) add(`${at}.name`, 'name_taken');
		names.add(name.toLocaleLowerCase());
		if (ids.has(b.id)) add(`${at}.id`, 'id_taken');
		ids.add(b.id);
		if (b.kind === 'standing') {
			if (!Number.isInteger(b.capacity) || b.capacity < 1 || b.capacity > LIMITS.capacity)
				add(`${at}.capacity`, 'capacity_range');
			return;
		}
		if (b.rows.length < 1 || b.rows.length > LIMITS.rows) add(`${at}.rows`, 'rows_range');
		const labels = new Set<string>();
		b.rows.forEach((r, j) => {
			const row = `${at}.rows.${j}`;
			if (labels.has(r.label)) add(`${row}.label`, 'row_label_taken');
			labels.add(r.label);
			const seatsOk = Number.isInteger(r.seats) && r.seats >= 1 && r.seats <= LIMITS.seatsPerRow;
			if (!seatsOk) add(`${row}.seats`, 'seats_range');
			if ((r.gaps ?? []).some((n) => n >= r.seats)) add(`${row}.gaps`, 'aisle_after_last');
			const removed = new Set(r.removed ?? []);
			if ([...removed].some((n) => n < 1 || n > r.seats)) add(`${row}.removed`, 'removed_outside');
			else if (seatsOk && removed.size >= r.seats) add(`${row}.removed`, 'row_empty');
		});
	});
	return issues;
}
