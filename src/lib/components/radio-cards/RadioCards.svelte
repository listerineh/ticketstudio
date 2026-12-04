<script lang="ts" module>
	export type RadioCardOption = {
		value: string;
		label: string;
		/** A second line: what choosing it means. */
		description?: string;
		disabled?: boolean;
	};
</script>

<script lang="ts">
	// One choice among a few, each a card with a title and a line of detail (the checkout's
	// sample cards). Native radios underneath: arrow keys, one tab stop, form posts and
	// labelling all come from the browser, so it works before and without JavaScript.
	// The marker is round, the one curve in the poster: a square would read as a checkbox.
	// The chosen card is told three ways, never by colour alone: the filled marker, a heavier
	// border and the radio's own checked state.
	let {
		legend,
		name,
		options,
		value = $bindable(''),
		required = false,
		disabled = false,
		hint
	}: {
		/** The group's name, said before its options. */
		legend: string;
		/** The form field the chosen value posts as. */
		name: string;
		options: RadioCardOption[];
		value?: string;
		required?: boolean;
		disabled?: boolean;
		hint?: string;
	} = $props();

	const uid = $props.id();
</script>

<fieldset
	class="flex flex-col gap-3"
	{disabled}
	aria-describedby={hint ? `${uid}-hint` : undefined}
>
	<legend class="mb-1 font-semibold">{legend}</legend>
	{#if hint}<p id="{uid}-hint" class="text-sm text-muted">{hint}</p>{/if}
	{#each options as option (option.value)}
		{@const id = `${uid}-${option.value}`}
		<label
			for={id}
			class="flex cursor-pointer items-start gap-3 border-[length:var(--border-width)] border-line bg-ground-raised p-4 has-checked:border-line-strong has-checked:shadow-[inset_0_0_0_2px_var(--line-strong)] has-disabled:cursor-not-allowed has-disabled:opacity-50"
		>
			<input
				{id}
				type="radio"
				{name}
				value={option.value}
				bind:group={value}
				{required}
				disabled={option.disabled}
				aria-describedby={option.description ? `${id}-desc` : undefined}
				class="mt-1 size-5 shrink-0 cursor-[inherit] appearance-none rounded-full border-2 border-line-strong bg-ground checked:bg-text checked:shadow-[inset_0_0_0_3px_var(--ground)]"
			/>
			<span class="flex min-w-0 flex-col gap-1">
				<span class="font-semibold">{option.label}</span>
				{#if option.description}
					<span id="{id}-desc" class="text-sm text-muted">{option.description}</span>
				{/if}
			</span>
		</label>
	{/each}
</fieldset>
