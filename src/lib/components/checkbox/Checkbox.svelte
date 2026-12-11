<script lang="ts">
	// One yes-or-no a person must say on purpose (the Studio's "I understand" before publishing).
	// A native checkbox underneath: Space toggles it, the form posts it and `required` holds
	// before and without JavaScript. Checked is told by the tick, never by colour alone. An
	// error is said next to it and tied to it (`aria-invalid`, `aria-describedby`).
	let {
		label,
		name,
		value = 'on',
		checked = $bindable(false),
		required = false,
		disabled = false,
		hint,
		error
	}: {
		/** What saying yes means, said as the box's name. */
		label: string;
		/** The form field it posts as, only when checked. */
		name: string;
		value?: string;
		checked?: boolean;
		required?: boolean;
		disabled?: boolean;
		hint?: string;
		error?: string;
	} = $props();

	const uid = $props.id();
	const described = $derived(
		[hint ? `${uid}-hint` : '', error ? `${uid}-error` : ''].filter(Boolean).join(' ') || undefined
	);
</script>

<div class="flex flex-col gap-2">
	<label
		for={uid}
		class="flex cursor-pointer items-start gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-50"
	>
		<span class="relative mt-0.5 flex size-6 shrink-0">
			<input
				id={uid}
				type="checkbox"
				{name}
				{value}
				bind:checked
				{required}
				{disabled}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={described}
				class="peer size-6 cursor-[inherit] appearance-none border-2 border-line-strong bg-ground checked:bg-text aria-invalid:border-danger"
			/>
			<svg
				viewBox="0 0 24 24"
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 hidden size-6 fill-none stroke-ground stroke-[3] peer-checked:block"
			>
				<path d="M5 12.5l4.5 4.5L19 7.5" />
			</svg>
		</span>
		<span class="font-semibold">{label}</span>
	</label>
	{#if hint}<p id="{uid}-hint" class="pl-9 text-sm text-muted">{hint}</p>{/if}
	{#if error}<p id="{uid}-error" class="pl-9 text-sm font-semibold text-danger">{error}</p>{/if}
</div>
