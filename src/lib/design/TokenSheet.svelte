<script lang="ts">
	// A living sheet of the tokens in tokens.css, rendered with the tokens themselves.
	const inks = ['ink-black', 'ink-paper', 'ink-pink', 'ink-green', 'ink-yellow', 'ink-orange'];
	const semantic = [
		['ground', 'Page ground'],
		['ground-raised', 'Raised ground'],
		['text', 'Text'],
		['text-muted', 'Muted text'],
		['line', 'Rules'],
		['action', 'Primary action'],
		['focus', 'Focus ring'],
		['danger', 'Error'],
		['success', 'Success'],
		['live', 'Live (a running hold)']
	];
	const bands = [
		['band-hook', 'Hook'],
		['band-date', 'Date'],
		['band-venue', 'Venue'],
		['band-action', 'Action']
	];
</script>

<div class="space-y-10 font-sans text-text">
	<section aria-labelledby="inks">
		<h2 id="inks" class="font-display text-display-m uppercase">Inks</h2>
		<ul class="mt-4 grid grid-cols-3 gap-3">
			{#each inks as ink (ink)}
				<li>
					<span class="block h-16 border-2 border-line" style:background="var(--{ink})"></span>
					<code class="mt-1 block font-mono text-sm">--{ink}</code>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="semantic">
		<h2 id="semantic" class="font-display text-display-m uppercase">Semantic</h2>
		<ul class="mt-4 grid grid-cols-2 gap-3">
			{#each semantic as [token, label] (token)}
				<li class="flex items-center gap-3">
					<span class="h-10 w-10 shrink-0 border-2 border-line" style:background="var(--{token})"
					></span>
					<span
						><span class="block">{label}</span><code class="font-mono text-sm text-muted"
							>--{token}</code
						></span
					>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="bands">
		<h2 id="bands" class="font-display text-display-m uppercase">Bands</h2>
		<div class="mt-4">
			{#each bands as [token, label] (token)}
				<p
					class="px-4 py-3 text-lg font-bold text-band-text uppercase"
					style:background="var(--{token})"
				>
					{label} · <code class="font-mono text-sm normal-case">--{token}</code>
				</p>
			{/each}
		</div>
	</section>

	<section aria-labelledby="type">
		<h2 id="type" class="font-display text-display-m uppercase">Type</h2>
		<p
			class="mt-4 font-display text-display-xl leading-[var(--leading-display)] text-display-1 uppercase"
		>
			Display XL
		</p>
		<p
			class="font-display text-display-l leading-[var(--leading-display)] text-display-2 uppercase"
		>
			Display L
		</p>
		<p class="font-display text-display-m uppercase">Display M</p>
		<p class="mt-4 max-w-[65ch] text-lg">Body large, Geist: the text people read at length.</p>
		<p class="max-w-[65ch]">Body, Geist: seats are held for ten minutes while you pay.</p>
		<p class="font-mono text-sm tabular-nums">Mono, tabular: 19:00 · 21:15 · $35.00</p>
	</section>
</div>
