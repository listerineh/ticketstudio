<script lang="ts">
	// The talón, drawn inline from the shared geometry. `color` is the full-ink mark; `mono` is a
	// one-colour silhouette in currentColor (bands and perforation knocked out), for grounds and
	// prints where the inks cannot go.
	import { bands, INK, notches, perforation, stub, VIEWBOX } from './geometry.js';

	let {
		size = 32,
		tone = 'color',
		label
	}: {
		size?: number;
		tone?: 'color' | 'mono';
		/** Accessible name. Without one the mark is decorative (aria-hidden). */
		label?: string;
	} = $props();

	const id = $props.id();
	const { x, y1, y2, width, dash } = perforation;
	// In mono the bands read as three slabs: the gaps between them are cut out.
	const gaps = bands.slice(1).map((b) => b.y);
</script>

<svg
	viewBox="0 0 {VIEWBOX} {VIEWBOX}"
	width={size}
	height={size}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	class="shrink-0"
>
	<mask id="{id}-cut">
		<rect width={VIEWBOX} height={VIEWBOX} fill="#fff" />
		{#each notches as n (n.cx)}<circle cx={n.cx} cy={n.cy} r={n.r} fill="#000" />{/each}
		{#if tone === 'mono'}
			{#each gaps as gy (gy)}<rect
					x={stub.x}
					y={gy - 1}
					width={stub.width}
					height="2"
					fill="#000"
				/>{/each}
			<line x1={x} {y1} x2={x} {y2} stroke="#000" stroke-width={width} stroke-dasharray={dash} />
		{/if}
	</mask>
	{#if tone === 'mono'}
		<rect
			x={stub.x}
			y={stub.y}
			width={stub.width}
			height={stub.height}
			fill="currentColor"
			mask="url(#{id}-cut)"
		/>
	{:else}
		<g mask="url(#{id}-cut)">
			<rect x={stub.x} y={stub.y} width={stub.width} height={stub.height} fill={INK.black} />
			{#each bands as b (b.y)}<rect
					x={b.x}
					y={b.y}
					width={b.width}
					height={b.height}
					fill={b.ink}
				/>{/each}
		</g>
		<line x1={x} {y1} x2={x} {y2} stroke={INK.black} stroke-width={width} stroke-dasharray={dash} />
	{/if}
</svg>
