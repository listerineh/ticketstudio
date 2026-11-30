<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import type { FieldControl } from '#lib/components/field/Field.svelte';
	import { inputClasses } from './input-classes.js';

	let {
		control,
		value = $bindable(''),
		class: className = '',
		...rest
	}: Omit<HTMLInputAttributes, 'value'> & {
		/** From the surrounding Field: id, description and validity. */
		control: FieldControl;
		value?: string;
	} = $props();
</script>

<input
	{...rest}
	id={control.id}
	bind:value
	required={control.required}
	aria-invalid={control.invalid || undefined}
	aria-describedby={control.describedby}
	class="{inputClasses(control.invalid)} {className}"
/>
