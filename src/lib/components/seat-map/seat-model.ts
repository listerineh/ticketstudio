/**
 * The seat map's model, apart from its rendering: where each seat is drawn, what state it is in,
 * and where the keyboard goes next. Pure functions, unit-tested; the component only paints.
 */
import { seatsOf } from '#lib/api/layout.js';
import type { Block, SeatState, VenueBlock } from '#lib/api/schemas.js';

/** Drawing units: one unit is one CSS pixel at natural size. */
export const SEAT = 16;
export const GAP = 4;
export const AISLE = 14;
export const ROW_LABEL = 24;
export const ROW_GAP = 6;

/** `unknown` until availability arrives: the map never shows a guess as a fact. */
export type MapState = SeatState | 'unknown';

export interface MapSeat {
	id: string;
	row: string;
	number: number;
	x: number;
	y: number;
}

export interface MapRow {
	label: string;
	y: number;
	seats: MapSeat[];
}

export interface SeatedLayout {
	kind: 'seated';
	id: string;
	name: string;
	/** Absent in the Studio's preview of a venue's saved layout: prices belong to an event. */
	priceCents?: number;
	width: number;
	height: number;
	rows: MapRow[];
}

export interface ZoneLayout {
	kind: 'standing';
	id: string;
	name: string;
	priceCents?: number;
	capacity: number;
}

export type BlockLayout = SeatedLayout | ZoneLayout;

/**
 * Places every seat. A seat's x comes from its number, so a removed seat leaves its hole and an
 * aisle widens the gap after it: the map looks like the room.
 */
export function layoutBlocks(blocks: ReadonlyArray<Block | VenueBlock>): BlockLayout[] {
	return blocks.map((block) => {
		if (block.kind === 'standing') {
			const { id, name, capacity } = block;
			return { kind: 'standing', id, name, capacity, ...price(block) };
		}
		const seats = seatsOf({ ...block, priceCents: 'priceCents' in block ? block.priceCents : 0 });
		let width = 0;
		const rows: MapRow[] = block.rows.map((row, i) => {
			const gaps = [...(row.gaps ?? [])].sort((a, b) => a - b);
			const xOf = (n: number) =>
				ROW_LABEL + (n - 1) * (SEAT + GAP) + gaps.filter((g) => g < n).length * AISLE;
			width = Math.max(width, xOf(row.seats) + SEAT);
			const y = i * (SEAT + ROW_GAP);
			return {
				label: row.label,
				y,
				seats: seats
					.filter((s) => s.row === row.label)
					.map((s) => ({ id: s.id, row: s.row, number: s.number, x: xOf(s.number), y }))
			};
		});
		return {
			kind: 'seated',
			id: block.id,
			name: block.name,
			...price(block),
			width,
			height: rows.length * (SEAT + ROW_GAP) - ROW_GAP,
			rows
		};
	});
}

function price(block: Block | VenueBlock): { priceCents?: number } {
	return 'priceCents' in block ? { priceCents: block.priceCents } : {};
}

/** Seat states keyed by seat id; a reactive map in the page, so only changed seats repaint. */
export type SeatStates = ReadonlyMap<string, SeatState>;

export function stateOf(states: SeatStates | null, id: string): MapState {
	return states?.get(id) ?? 'unknown';
}

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';
export const NAV_KEYS: readonly string[] = [
	'ArrowLeft',
	'ArrowRight',
	'ArrowUp',
	'ArrowDown',
	'Home',
	'End'
];

/**
 * The seat the keyboard moves to. Left and right walk the row; up and down go to the nearest
 * seat by position in the next row, so aisles and removed seats behave as they look. Stays put
 * at an edge.
 */
export function nextSeat(layout: SeatedLayout, fromId: string, key: NavKey): string {
	const r = layout.rows.findIndex((row) => row.seats.some((s) => s.id === fromId));
	if (r < 0) return fromId;
	const row = layout.rows[r].seats;
	const i = row.findIndex((s) => s.id === fromId);
	switch (key) {
		case 'ArrowLeft':
			return row[Math.max(0, i - 1)].id;
		case 'ArrowRight':
			return row[Math.min(row.length - 1, i + 1)].id;
		case 'Home':
			return row[0].id;
		case 'End':
			return row[row.length - 1].id;
		case 'ArrowUp':
		case 'ArrowDown': {
			const target = layout.rows[r + (key === 'ArrowUp' ? -1 : 1)];
			if (!target || target.seats.length === 0) return fromId;
			const x = row[i].x;
			return target.seats.reduce((best, s) => (Math.abs(s.x - x) < Math.abs(best.x - x) ? s : best))
				.id;
		}
	}
}

/** Where focus starts: the first available seat, else the first seat. */
export function firstSeat(layout: SeatedLayout, states: SeatStates | null): string {
	const all = layout.rows.flatMap((r) => r.seats);
	return (all.find((s) => stateOf(states, s.id) === 'available') ?? all[0]).id;
}

/** "Platea B-4": the seat's section, row and number; the id itself if the room lacks it. */
export function seatLabel(layout: readonly BlockLayout[], id: string): string {
	for (const block of layout) {
		if (block.kind !== 'seated') continue;
		for (const row of block.rows)
			for (const s of row.seats) if (s.id === id) return `${block.name} ${s.row}-${s.number}`;
	}
	return id;
}

/** The section a seat belongs to, by the room's layout. */
export function sectionOf(layout: readonly BlockLayout[], seatId: string): string | null {
	for (const block of layout)
		if (block.kind === 'seated' && block.rows.some((r) => r.seats.some((s) => s.id === seatId)))
			return block.id;
	return null;
}
