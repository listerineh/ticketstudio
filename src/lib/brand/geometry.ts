/**
 * The TicketStudio mark, "el talón": a ticket stub made of the poster's bands. One source for
 * every rendering of it (the Mark component, the favicon and the generated PNG icons), so the
 * shapes can never drift apart. Coordinates live on a 64 × 64 grid.
 */
export const VIEWBOX = 64;

/** Poster inks, the same values as `--ink-*` in tokens.css. */
export const INK = {
	black: '#0b0b0b',
	paper: '#f7f3ea',
	pink: '#ff3ea5',
	yellow: '#ffe600',
	green: '#3cff6b'
} as const;

/** The stub's outline; the notches are cut out of it on both sides. */
export const stub = { x: 2, y: 6, width: 60, height: 52 };
export const notches = [
	{ cx: 2, cy: 32, r: 8 },
	{ cx: 62, cy: 32, r: 8 }
];

/** The three bands, top to bottom, inside a 4-unit black frame. */
export const bands = [
	{ y: 10, height: 15, ink: INK.pink },
	{ y: 25, height: 14, ink: INK.yellow },
	{ y: 39, height: 15, ink: INK.green }
].map((band) => ({ ...band, x: 6, width: 52 }));

/** The tear line between the ticket and its stub. */
export const perforation = { x: 44, y1: 10, y2: 54, width: 3, dash: '4 3' };

/** The full-colour mark as a standalone SVG document (favicon, icon templates). */
export function markSvg(): string {
	const holes = notches
		.map((n) => `<circle cx="${n.cx}" cy="${n.cy}" r="${n.r}" fill="#000"/>`)
		.join('');
	const rows = bands
		.map(
			(b) => `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${b.ink}"/>`
		)
		.join('');
	const { x, y1, y2, width, dash } = perforation;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}">` +
		`<mask id="n"><rect width="${VIEWBOX}" height="${VIEWBOX}" fill="#fff"/>${holes}</mask>` +
		`<g mask="url(#n)"><rect x="${stub.x}" y="${stub.y}" width="${stub.width}" height="${stub.height}" fill="${INK.black}"/>${rows}</g>` +
		`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${INK.black}" stroke-width="${width}" stroke-dasharray="${dash}"/>` +
		`</svg>`
	);
}
