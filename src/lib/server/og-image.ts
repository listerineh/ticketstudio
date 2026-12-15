import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { INK } from '#lib/brand/geometry.js';

/**
 * An event's share image (D4; F4 slice d, decisions 1 and 3): the default image's ticket, with
 * the date on the pink band, the name on the yellow one and the city on the green one, in Anton
 * only. 1200 × 630, what Open Graph and X's large card expect.
 */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** What Anton's latin file draws (its `unicode-range` in @fontsource/anton/unicode.json). */
const LATIN: readonly [number, number][] = [
	[0x0000, 0x00ff],
	[0x0131, 0x0131],
	[0x0152, 0x0153],
	[0x02bb, 0x02bc],
	[0x02c6, 0x02c6],
	[0x02da, 0x02da],
	[0x02dc, 0x02dc],
	[0x0304, 0x0304],
	[0x0308, 0x0308],
	[0x0329, 0x0329],
	[0x2000, 0x206f],
	[0x20ac, 0x20ac],
	[0x2122, 0x2122],
	[0x2191, 0x2191],
	[0x2193, 0x2193],
	[0x2212, 0x2212],
	[0x2215, 0x2215],
	[0xfeff, 0xfeff],
	[0xfffd, 0xfffd]
];

/**
 * Whether Anton draws every character of `text`, upper-cased as the image shows it. A name it
 * cannot draw gets the default image instead of boxes (decision 3).
 */
export function drawable(text: string): boolean {
	for (const char of text.toUpperCase()) {
		const code = char.codePointAt(0)!;
		if (!LATIN.some(([from, to]) => code >= from && code <= to)) return false;
	}
	return true;
}

/** The text's width at 1 px, in Anton's upper case: about 0.47 em a character, measured. */
const EM_PER_CHAR = 0.47;
/** The yellow band's room for the name: left of the perforation, inside its padding. */
const NAME_WIDTH = 740;

/**
 * The name's size and lines: as large as one line allows up to 136 px (the default image's
 * size), then two lines up to 88 px, never under 48 px; past that the second line is cut
 * with an ellipsis.
 */
export function nameFit(name: string): { size: number; lines: 1 | 2 } {
	const oneLine = NAME_WIDTH / (name.length * EM_PER_CHAR);
	if (oneLine >= 72) return { size: Math.min(136, Math.floor(oneLine)), lines: 1 };
	const twoLines = (NAME_WIDTH * 2 * 0.9) / (name.length * EM_PER_CHAR);
	return { size: Math.max(48, Math.min(88, Math.floor(twoLines))), lines: 2 };
}

export interface PosterParts {
	name: string;
	/** As the page writes it, in the page's language. */
	date: string;
	city: string;
}

type Node = { type: string; props: Record<string, unknown> };
const box = (style: Record<string, unknown>, children?: Node[] | string): Node => ({
	type: 'div',
	props: { style: { display: 'flex', ...style }, children }
});

function poster({ name, date, city }: PosterParts): Node {
	const fit = nameFit(name);
	const band = (background: string, height: number, children: Node[] | string) =>
		box(
			{
				background,
				height,
				alignItems: 'center',
				// Clear of the notches, which bite 70 px into the ticket.
				paddingLeft: 96,
				paddingRight: 300,
				color: INK.black
			},
			children
		);
	const notch = (side: 'left' | 'right') =>
		box({
			position: 'absolute',
			top: OG_HEIGHT / 2 - 70,
			[side]: -30,
			width: 140,
			height: 140,
			borderRadius: 70,
			background: INK.black
		});
	return box(
		{
			width: OG_WIDTH,
			height: OG_HEIGHT,
			background: INK.black,
			fontFamily: 'Anton',
			textTransform: 'uppercase'
		},
		[
			box(
				{
					position: 'absolute',
					top: 40,
					left: 40,
					width: OG_WIDTH - 80,
					height: OG_HEIGHT - 80,
					flexDirection: 'column',
					overflow: 'hidden'
				},
				[
					band(INK.pink, 174, [box({ fontSize: 56, letterSpacing: 1 }, date)]),
					band(INK.yellow, 202, [
						box(
							{
								fontSize: fit.size,
								lineHeight: 1,
								letterSpacing: fit.size / 100,
								...(fit.lines === 2 ? { display: 'block', lineClamp: 2 } : {})
							},
							name
						)
					]),
					band(INK.green, 174, [box({ fontSize: 56, letterSpacing: 1 }, city)]),
					box({
						position: 'absolute',
						top: 0,
						bottom: 0,
						left: '78%',
						borderLeft: `12px dashed ${INK.black}`
					})
				]
			),
			notch('left'),
			notch('right')
		]
	);
}

/** The poster as a PNG, drawn with `anton` (the latin WOFF's bytes). */
export async function renderPoster(
	parts: PosterParts,
	anton: ArrayBuffer
): Promise<Uint8Array<ArrayBuffer>> {
	const svg = await satori(poster(parts) as never, {
		width: OG_WIDTH,
		height: OG_HEIGHT,
		fonts: [{ name: 'Anton', data: anton, weight: 400, style: 'normal' }]
	});
	return new Uint8Array(
		new Resvg(svg, { fitTo: { mode: 'width', value: OG_WIDTH } }).render().asPng()
	);
}
