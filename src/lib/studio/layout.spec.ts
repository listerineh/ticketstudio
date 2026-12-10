import { describe, expect, it } from 'vitest';
import { VenueInput, type VenueLayout } from '#lib/api/schemas.js';
import {
	LIMITS,
	addSeated,
	addStanding,
	capacityOf,
	idFrom,
	moveBlock,
	removeBlock,
	renameBlock,
	rowLabel,
	numbersIn,
	setAisles,
	setCapacity,
	setRemoved,
	setRowCount,
	setRowLabel,
	setSeats,
	toggleAisle,
	toggleRemoved,
	validateLayout
} from './layout.js';

const empty: VenueLayout = { id: 'standard', name: 'Standard', blocks: [] };
const hall = () => addStanding(addSeated(empty, 'Platea', { rows: 3, seats: 10 }), 'Pista', 80);

/** What catalog would say: the layout inside a venue, through C10's own schema. */
const acceptedByCatalog = (layout: VenueLayout) =>
	VenueInput.safeParse({ name: 'Hall', address: 'Street 1', city: 'Quito', layouts: [layout] })
		.success;

describe('ids and labels', () => {
	it.each([
		['Platea', 'platea'],
		['Balcón 2', 'balcon-2'],
		['  VIP / Palco!! ', 'vip-palco'],
		['ñandú', 'nandu'],
		['¿?', 'block'],
		['x'.repeat(40), 'x'.repeat(32)]
	])('%j → %s', (name, id) => expect(idFrom(name)).toBe(id));

	it('a second block with the same name gets the next free id and name; renaming keeps the id', () => {
		const twice = addSeated(addSeated(empty, 'Platea'), 'platea');
		expect(twice.blocks.map((b) => [b.id, b.name])).toEqual([
			['platea', 'Platea'],
			['platea-2', 'platea 2']
		]);
		const renamed = renameBlock(twice, 'platea-2', 'Platea alta');
		expect(renamed.blocks[1]).toMatchObject({ id: 'platea-2', name: 'Platea alta' });
		const long = addSeated(addSeated(empty, 'y'.repeat(40)), 'y'.repeat(40));
		expect(long.blocks[1].id).toBe(`${'y'.repeat(30)}-2`);
	});

	it('rows are labelled A…Z, then AA, AB', () => {
		expect([0, 1, 25, 26, 27, 51, 52].map(rowLabel)).toEqual([
			'A',
			'B',
			'Z',
			'AA',
			'AB',
			'AZ',
			'BA'
		]);
	});
});

describe('editing blocks', () => {
	it('adds a seated block and a standing zone, and counts their places', () => {
		const layout = hall();
		expect(layout.blocks[0]).toMatchObject({
			kind: 'seated',
			id: 'platea',
			rows: [
				{ label: 'A', seats: 10 },
				{ label: 'B', seats: 10 },
				{ label: 'C', seats: 10 }
			]
		});
		expect(layout.blocks[1]).toEqual({
			kind: 'standing',
			id: 'pista',
			name: 'Pista',
			capacity: 80
		});
		expect(capacityOf(layout)).toBe(110);
		expect(acceptedByCatalog(layout)).toBe(true);
	});

	it('never changes the layout it is given', () => {
		const layout = hall();
		const frozen = structuredClone(layout);
		setSeats(layout, 'platea', 'all', 4);
		toggleRemoved(layout, 'platea', 0, 1);
		moveBlock(layout, 'pista', 'up');
		removeBlock(layout, 'platea');
		expect(layout).toEqual(frozen);
	});

	it('an edit that changes nothing returns the same layout (no needless save)', () => {
		const layout = hall();
		expect(setSeats(layout, 'platea', 'all', 10)).toBe(layout);
		expect(setCapacity(layout, 'pista', 80)).toBe(layout);
		expect(moveBlock(layout, 'platea', 'up')).toBe(layout);
		expect(moveBlock(layout, 'pista', 'down')).toBe(layout);
		expect(removeBlock(layout, 'nope')).toBe(layout);
		expect(setCapacity(layout, 'platea', 5)).toBe(layout);
	});

	it('moves a block up and down, and removes it', () => {
		const three = addSeated(hall(), 'Balcón');
		const up = moveBlock(three, 'balcon', 'up');
		expect(up.blocks.map((b) => b.id)).toEqual(['platea', 'balcon', 'pista']);
		expect(moveBlock(up, 'balcon', 'down').blocks.map((b) => b.id)).toEqual(
			three.blocks.map((b) => b.id)
		);
		expect(removeBlock(three, 'pista').blocks.map((b) => b.id)).toEqual(['platea', 'balcon']);
	});

	it('keeps sizes within catalog’s limits', () => {
		const huge = addSeated(empty, 'Big', { rows: 500, seats: 1_000 });
		expect(huge.blocks[0]).toMatchObject({ rows: expect.any(Array) });
		const rows = huge.blocks[0].kind === 'seated' ? huge.blocks[0].rows : [];
		expect([rows.length, rows[0].seats]).toEqual([LIMITS.rows, LIMITS.seatsPerRow]);
		expect(setCapacity(hall(), 'pista', 10_000_000).blocks[1]).toMatchObject({
			capacity: LIMITS.capacity
		});
		expect(setCapacity(hall(), 'pista', 0).blocks[1]).toMatchObject({ capacity: 1 });
		let full = empty;
		for (let i = 0; i < LIMITS.blocks + 3; i++) full = addStanding(full, `Zone ${i}`);
		expect(full.blocks).toHaveLength(LIMITS.blocks);
	});
});

describe('rows, aisles and removed seats', () => {
	const seatedRows = (layout: VenueLayout, i = 0) => {
		const block = layout.blocks[i];
		if (block.kind !== 'seated') throw new Error('not seated');
		return block.rows;
	};

	it('adds rows at the back with the last row’s seats, and drops rows from the back', () => {
		const wider = setSeats(hall(), 'platea', 2, 14);
		const five = setRowCount(wider, 'platea', 5);
		expect(seatedRows(five).map((r) => [r.label, r.seats])).toEqual([
			['A', 10],
			['B', 10],
			['C', 14],
			['D', 14],
			['E', 14]
		]);
		expect(seatedRows(setRowCount(five, 'platea', 2)).map((r) => r.label)).toEqual(['A', 'B']);
		const relabelled = setRowLabel(five, 'platea', 0, 'AA');
		expect(seatedRows(setRowCount(relabelled, 'platea', 6)).at(-1)?.label).toBe('A');
	});

	it('an aisle sits after a seat before the last; toggling it twice takes it away', () => {
		const aisle = toggleAisle(hall(), 'platea', 0, 5);
		expect(seatedRows(aisle)[0]).toEqual({ label: 'A', seats: 10, gaps: [5] });
		expect(toggleAisle(hall(), 'platea', 0, 10)).toEqual(hall());
		expect(seatedRows(toggleAisle(aisle, 'platea', 0, 5))[0]).toEqual({ label: 'A', seats: 10 });
	});

	it('a removed seat keeps the others’ numbers, and the last seat of a row stays', () => {
		let layout = setSeats(hall(), 'platea', 0, 2);
		layout = toggleRemoved(layout, 'platea', 0, 1);
		expect(seatedRows(layout)[0]).toEqual({ label: 'A', seats: 2, removed: [1] });
		expect(toggleRemoved(layout, 'platea', 0, 2)).toBe(layout);
		expect(capacityOf(layout)).toBe(1 + 10 + 10 + 80);
	});

	it('a shorter row drops aisles and removed seats past its end', () => {
		let layout = toggleAisle(hall(), 'platea', 0, 8);
		layout = toggleAisle(layout, 'platea', 0, 3);
		layout = toggleRemoved(layout, 'platea', 0, 9);
		layout = toggleRemoved(layout, 'platea', 0, 2);
		expect(seatedRows(setSeats(layout, 'platea', 0, 6))[0]).toEqual({
			label: 'A',
			seats: 6,
			gaps: [3],
			removed: [2]
		});
	});

	it('an aisle after what becomes the last seat goes too', () => {
		const layout = toggleAisle(hall(), 'platea', 0, 6);
		expect(seatedRows(setSeats(layout, 'platea', 0, 6))[0]).toEqual({ label: 'A', seats: 6 });
	});

	it('typed lists of aisles and removed seats keep only what the row can have', () => {
		expect(numbersIn(' 6, 12;3  x 9')).toEqual([6, 12, 3, 9]);
		const aisles = setAisles(hall(), 'platea', 0, [6, 3, 6, 10, 0, 40]);
		expect(seatedRows(aisles)[0]).toEqual({ label: 'A', seats: 10, gaps: [3, 6] });
		expect(setAisles(aisles, 'platea', 0, [6, 3])).toBe(aisles);
		expect(seatedRows(setAisles(aisles, 'platea', 0, []))[0]).toEqual({ label: 'A', seats: 10 });
		const two = setSeats(hall(), 'platea', 0, 2);
		expect(seatedRows(setRemoved(two, 'platea', 0, [2, 1, 3]))[0]).toEqual({
			label: 'A',
			seats: 2,
			removed: [1]
		});
	});

	it('a row label another row has is refused', () => {
		const layout = hall();
		expect(setRowLabel(layout, 'platea', 1, 'A')).toBe(layout);
		expect(seatedRows(setRowLabel(layout, 'platea', 1, ' BB '))[1].label).toBe('BB');
	});
});

describe('validateLayout', () => {
	it('a layout built with these rules has no issues', () => {
		expect(validateLayout(hall())).toEqual([]);
	});

	it('names each problem where catalog would', () => {
		const broken: VenueLayout = {
			id: 'x',
			name: 'X',
			blocks: [
				{
					kind: 'seated',
					id: 'a',
					name: 'Platea',
					rows: [
						{ label: 'A', seats: 4, gaps: [4], removed: [5] },
						{ label: 'A', seats: 2, removed: [1, 2] },
						{ label: 'C', seats: 0 }
					]
				},
				{ kind: 'standing', id: 'a', name: ' platea ', capacity: 0 },
				{ kind: 'standing', id: 'b', name: '  ', capacity: 1 }
			]
		};
		expect(validateLayout(broken)).toEqual([
			{ path: 'blocks.0.rows.0.gaps', code: 'aisle_after_last' },
			{ path: 'blocks.0.rows.0.removed', code: 'removed_outside' },
			{ path: 'blocks.0.rows.1.label', code: 'row_label_taken' },
			{ path: 'blocks.0.rows.1.removed', code: 'row_empty' },
			{ path: 'blocks.0.rows.2.seats', code: 'seats_range' },
			{ path: 'blocks.1.name', code: 'name_taken' },
			{ path: 'blocks.1.id', code: 'id_taken' },
			{ path: 'blocks.1.capacity', code: 'capacity_range' },
			{ path: 'blocks.2.name', code: 'name_required' }
		]);
		expect(validateLayout(empty)).toEqual([{ path: 'blocks', code: 'no_blocks' }]);
	});

	it('random edits always leave a layout catalog accepts', () => {
		let seed = 7;
		const random = (n: number) => {
			seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
			return seed % n;
		};
		let layout = hall();
		for (let step = 0; step < 2_000; step++) {
			const blocks = layout.blocks;
			const block = blocks[random(blocks.length)];
			const rowCount = block?.kind === 'seated' ? block.rows.length : 1;
			const row = random(rowCount);
			const ops = [
				() =>
					addSeated(layout, ['Platea', 'Balcón', 'Palco'][random(3)], {
						rows: random(8) + 1,
						seats: random(30) + 1
					}),
				() => addStanding(layout, ['Pista', 'General'][random(2)], random(500)),
				() => (blocks.length > 1 ? removeBlock(layout, block.id) : layout),
				() => moveBlock(layout, block.id, random(2) ? 'up' : 'down'),
				() => setRowCount(layout, block.id, random(12)),
				() => setSeats(layout, block.id, random(2) ? 'all' : row, random(40)),
				() => toggleAisle(layout, block.id, row, random(40)),
				() => toggleRemoved(layout, block.id, row, random(40) + 1),
				() => setCapacity(layout, block.id, random(1_000)),
				() => setRowLabel(layout, block.id, row, rowLabel(random(30))),
				() => setAisles(layout, block.id, row, [random(40), random(40)]),
				() => setRemoved(layout, block.id, row, [random(40), random(40), random(40)])
			];
			layout = ops[random(ops.length)]();
			if (!block) layout = addStanding(layout, 'Pista');
			expect(validateLayout(layout), `step ${step}`).toEqual([]);
		}
		expect(layout.blocks.length).toBeGreaterThan(0);
		expect(validateLayout(layout)).toEqual([]);
		expect(acceptedByCatalog(layout)).toBe(true);
	});
});
