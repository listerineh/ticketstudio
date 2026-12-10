<script lang="ts">
	// The room at a glance, like a cinema's plan: the stage, then every section laid out from it,
	// front to back. Each section is a link to its seat picker, so the plan works without JavaScript;
	// its width follows its widest row, so the room keeps its shape. Until the Studio gives each
	// block an explicit place (F3), the layout's order is the distance from the stage.
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { BlockLayout, SeatStates } from './seat-model.js';

	let {
		layout,
		states,
		zones,
		currency,
		locale,
		openId,
		hrefFor,
		onselect
	}: {
		layout: BlockLayout[];
		states: SeatStates | null;
		zones: Record<string, { available: number }> | null;
		currency: string;
		locale: string;
		/** The section shown below the plan, if any. */
		openId: string | null;
		/** The section's link, resolved by the caller. */
		hrefFor?: (id: string) => string;
		/** Instead of links: buttons that pick a section here (the Studio's block editor). */
		onselect?: (id: string) => void;
	} = $props();

	const widest = $derived(Math.max(...layout.map((b) => (b.kind === 'seated' ? b.width : 0)), 1));

	function left(block: BlockLayout): number | null {
		if (block.kind === 'standing') return zones?.[block.id]?.available ?? null;
		if (!states) return null;
		return block.rows.reduce(
			(n, row) => n + row.seats.filter((s) => states.get(s.id) === 'available').length,
			0
		);
	}
</script>

<div class="flex flex-col items-center gap-3">
	<!-- The stage: where the show is, so every section reads as near or far from it. -->
	<div
		class="w-full bg-band-date py-2 text-center font-display text-xl tracking-widest text-band-text uppercase [clip-path:polygon(4%_0,96%_0,100%_100%,0_100%)]"
	>
		{m.plan_stage()}
	</div>
	<ol class="flex w-full flex-col items-center gap-2" aria-label={m.plan_title()}>
		{#each layout as block (block.id)}
			{@const open = block.id === openId}
			{@const count = left(block)}
			{@const width =
				block.kind === 'standing' ? 100 : Math.max(55, Math.round((block.width / widest) * 100))}
			<li class="flex justify-center" style:width="{width}%">
				{#snippet section()}
					<span class="font-semibold">{block.name}</span>
					<span class="text-sm {open ? '' : 'text-muted'}">
						{block.kind === 'standing'
							? m.plan_standing()
							: m.plan_seated()}{#if block.priceCents !== undefined}
							· {money(block.priceCents, currency, locale)}{/if}
					</span>
					{#if count !== null}
						<span class="text-sm {open ? '' : 'text-muted'}">
							{block.kind === 'standing'
								? m.plan_places_left({ count })
								: m.plan_seats_left({ count })}
						</span>
					{/if}
				{/snippet}
				{#if onselect}
					<button
						type="button"
						aria-pressed={open}
						onclick={() => onselect(block.id)}
						class="flex w-full flex-col items-center gap-0.5 px-3 py-3 text-center transition-colors duration-[var(--duration-fast)]
						{block.kind === 'standing' ? 'border-2 border-dashed' : 'border-2'}
						{open
							? 'border-text bg-text text-ground'
							: 'border-line-strong bg-ground-raised hover:border-text'}"
						>{@render section()}</button
					>
				{:else}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						href={hrefFor?.(block.id)}
						data-sveltekit-reset="false"
						aria-current={open ? 'true' : undefined}
						class="flex w-full flex-col items-center gap-0.5 px-3 py-3 text-center transition-colors duration-[var(--duration-fast)]
						{block.kind === 'standing' ? 'border-2 border-dashed' : 'border-2'}
						{open
							? 'border-text bg-text text-ground'
							: 'border-line-strong bg-ground-raised hover:border-text'}">{@render section()}</a
					>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/if}
			</li>
		{/each}
	</ol>
</div>
