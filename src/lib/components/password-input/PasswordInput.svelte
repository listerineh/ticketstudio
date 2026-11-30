<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Eye, EyeOff } from '@lucide/svelte';
	import type { FieldControl } from '#lib/components/field/Field.svelte';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';

	let {
		control,
		value = $bindable(''),
		showLabel,
		hideLabel,
		...rest
	}: Omit<HTMLInputAttributes, 'value' | 'type'> & {
		control: FieldControl;
		value?: string;
		/** Accessible names of the reveal toggle, translated by the caller. */
		showLabel: string;
		hideLabel: string;
	} = $props();

	let visible = $state(false);
</script>

<div class="relative">
	<input
		{...rest}
		id={control.id}
		type={visible ? 'text' : 'password'}
		bind:value
		required={control.required}
		aria-invalid={control.invalid || undefined}
		aria-describedby={control.describedby}
		autocapitalize="off"
		spellcheck="false"
		class="{inputClasses(control.invalid)} pr-12"
	/>
	<button
		type="button"
		class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted hover:text-text"
		aria-controls={control.id}
		aria-pressed={visible}
		aria-label={visible ? hideLabel : showLabel}
		onclick={() => (visible = !visible)}
	>
		{#if visible}<EyeOff size={20} aria-hidden="true" />{:else}<Eye
				size={20}
				aria-hidden="true"
			/>{/if}
	</button>
</div>
