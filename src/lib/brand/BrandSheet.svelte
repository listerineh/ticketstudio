<script lang="ts">
	// The brand at work: the mark at real sizes on every ground, the lockups, the one-colour
	// versions and the favicon in a browser tab. The review page for legibility at 16 px.
	import Logo from './Logo.svelte';
	import Mark from './Mark.svelte';
	import { INK } from './geometry.js';

	const grounds = [
		['Black', INK.black],
		['Paper', INK.paper],
		['Pink', INK.pink],
		['Green', INK.green],
		['Yellow', INK.yellow],
		['Orange', '#ff7a00']
	] as const;
	const sizes = [16, 24, 32, 64, 128];
	const ink = (ground: string) => (ground === INK.black ? INK.paper : INK.black);
</script>

<div class="space-y-12 font-sans text-text">
	<section aria-labelledby="mark" class="space-y-3">
		<h2 id="mark" class="font-display text-display-m uppercase">El talón</h2>
		<div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each grounds as [name, ground] (name)}
				<div
					class="flex flex-col items-center gap-3 p-4"
					style:background={ground}
					style:color={ink(ground)}
				>
					<div class="flex items-end gap-3">
						{#each sizes as size (size)}<Mark {size} />{/each}
					</div>
					<div class="flex items-end gap-3">
						{#each sizes as size (size)}<Mark {size} tone="mono" />{/each}
					</div>
					<span class="text-xs font-semibold">{name}</span>
				</div>
			{/each}
		</div>
	</section>

	<section aria-labelledby="lockup" class="space-y-3">
		<h2 id="lockup" class="font-display text-display-m uppercase">Lockup</h2>
		<div class="grid grid-cols-1 gap-2 lg:grid-cols-2">
			{#each grounds as [name, ground] (name)}
				<div
					class="flex flex-col items-start gap-6 p-6"
					style:background={ground}
					style:color={ink(ground)}
				>
					<Logo
						size="l"
						endorsement="Powered by ticketmesh"
						tone={ground === INK.black || ground === INK.paper ? 'color' : 'mono'}
					/>
					<div class="flex flex-wrap items-center gap-6">
						<Logo size="m" />
						<Logo size="s" tone="mono" />
					</div>
				</div>
			{/each}
		</div>
	</section>

	<section aria-labelledby="tab" class="space-y-3">
		<h2 id="tab" class="font-display text-display-m uppercase">Favicon</h2>
		<div class="flex flex-wrap gap-2">
			{#each [['#dee1e6', '#1f1f1f'], ['#202124', '#e8eaed']] as [bar, fg] (bar)}
				<div
					class="inline-flex items-center gap-2 rounded-t-lg px-3 py-1.5 text-sm"
					style:background={bar}
					style:color={fg}
				>
					<Mark size={16} />
					<span>TicketStudio · Los Andes</span>
				</div>
			{/each}
		</div>
	</section>
</div>
