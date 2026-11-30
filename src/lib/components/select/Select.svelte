<script lang="ts" module>
	export type SelectOption = { value: string; label: string; disabled?: boolean };
</script>

<script lang="ts">
	import { Select } from 'bits-ui';
	import { Check, ChevronDown } from '@lucide/svelte';
	import type { FieldControl } from '#lib/components/field/Field.svelte';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';

	let {
		control,
		options,
		value = $bindable(''),
		placeholder,
		disabled = false,
		name
	}: {
		control: FieldControl;
		options: SelectOption[];
		value?: string;
		/** Shown until something is chosen. */
		placeholder: string;
		disabled?: boolean;
		/** Submits with a form through Bits UI's hidden input. */
		name?: string;
	} = $props();

	const selected = $derived(options.find((o) => o.value === value));
</script>

<!-- Bits UI owns focus, typeahead, arrow keys and ARIA; the look is the poster's. -->
<Select.Root type="single" bind:value items={options} {disabled} {name} required={control.required}>
	<Select.Trigger
		id={control.id}
		aria-labelledby={control.labelId}
		aria-describedby={control.describedby}
		aria-invalid={control.invalid || undefined}
		class="{inputClasses(control.invalid)} flex items-center justify-between gap-2 text-left"
	>
		<span class={selected ? '' : 'text-muted'}>{selected?.label ?? placeholder}</span>
		<ChevronDown size={20} aria-hidden="true" class="shrink-0" />
	</Select.Trigger>
	<Select.Portal>
		<Select.Content
			sideOffset={4}
			class="z-50 max-h-72 w-[var(--bits-select-anchor-width)] min-w-[var(--bits-select-anchor-width)] overflow-y-auto border-[length:var(--border-width)] border-line-strong bg-ground-raised text-text"
		>
			<Select.Viewport>
				{#each options as option (option.value)}
					<Select.Item
						value={option.value}
						label={option.label}
						disabled={option.disabled}
						aria-disabled={option.disabled || undefined}
						class="flex h-12 cursor-pointer items-center justify-between gap-3 px-3 text-base outline-none select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:bg-action data-highlighted:text-action-text"
					>
						{#snippet children({ selected: isSelected })}
							<span>{option.label}</span>
							{#if isSelected}<Check size={20} aria-hidden="true" />{/if}
						{/snippet}
					</Select.Item>
				{/each}
			</Select.Viewport>
		</Select.Content>
	</Select.Portal>
</Select.Root>
