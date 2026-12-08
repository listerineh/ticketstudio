<script lang="ts">
	// How many of something, between `min` and `max`: minus, the number, plus. Never a bare
	// `<input type="number">` (DS rule): the number is an ARIA spinbutton (arrow keys, Home, End),
	// and minus and plus are big targets beside it. With `name`, minus and plus submit the form
	// around it with `valueFor(n)` under that name (a GET form: the page with that number), so it
	// works before and without JavaScript; with JavaScript the click stays on the page and
	// `onchange` gets the number. At either end the button is off.
	let {
		label,
		value = $bindable(0),
		min = 0,
		max,
		lessLabel,
		moreLabel,
		hint,
		name,
		valueFor,
		onchange
	}: {
		/** What is counted: names the spinbutton. */
		label: string;
		value?: number;
		min?: number;
		/** At least `min`. */
		max: number;
		/** Names the minus button ("One fewer"). */
		lessLabel: string;
		/** Names the plus button ("One more"). */
		moreLabel: string;
		/** A line under it: the limit, the places left. */
		hint?: string;
		/** Minus and plus submit the surrounding form under this name, without JavaScript too. */
		name?: string;
		/** What they submit for `n`; `n` itself if left out. */
		valueFor?: (n: number) => string;
		onchange?: (n: number) => void;
	} = $props();

	const uid = $props.id();

	function set(n: number) {
		const next = Math.min(Math.max(n, min), max);
		if (next === value) return;
		value = next;
		onchange?.(next);
	}

	const step =
		'grid size-12 place-items-center text-2xl font-bold select-none aria-disabled:cursor-not-allowed aria-disabled:opacity-40';
</script>

{#snippet button(n: number, label: string, sign: string)}
	{@const off = n < min || n > max}
	<button
		type={name && !off ? 'submit' : 'button'}
		{name}
		value={name && (valueFor ? valueFor(n) : n)}
		aria-label={label}
		aria-disabled={off}
		class={step}
		onclick={(e) => {
			// In a form with no `onchange`, the submit does the counting.
			if (name && !onchange) return;
			e.preventDefault();
			if (!off) set(n);
		}}>{sign}</button
	>
{/snippet}

<div class="flex flex-col gap-2">
	<span id="{uid}-label" class="font-semibold">{label}</span>
	<div class="flex w-fit items-stretch border-[length:var(--border-width)] border-line-strong">
		{@render button(value - 1, lessLabel, '−')}
		<span
			role="spinbutton"
			tabindex="0"
			aria-labelledby="{uid}-label"
			aria-describedby={hint ? `${uid}-hint` : undefined}
			aria-valuenow={value}
			aria-valuemin={min}
			aria-valuemax={max}
			class="numeric grid min-w-14 place-items-center border-x-[length:var(--border-width)] border-line text-xl font-bold tabular-nums"
			onkeydown={(e) => {
				// Up and Right count one more, Down and Left one fewer, Home and End go to the ends.
				const to = {
					ArrowUp: value + 1,
					ArrowRight: value + 1,
					ArrowDown: value - 1,
					ArrowLeft: value - 1,
					Home: min,
					End: max
				}[e.key];
				if (to === undefined) return;
				e.preventDefault();
				set(to);
			}}>{value}</span
		>
		{@render button(value + 1, moreLabel, '+')}
	</div>
	{#if hint}<p id="{uid}-hint" class="text-sm text-muted">{hint}</p>{/if}
</div>
