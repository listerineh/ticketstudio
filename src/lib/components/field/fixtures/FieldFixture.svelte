<script lang="ts">
	// Test and story harness: one Field around each kind of control.
	import { Field } from '#lib/components/field/index.js';
	import { PasswordInput } from '#lib/components/password-input/index.js';
	import { Select, type SelectOption } from '#lib/components/select/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';

	let {
		kind = 'text',
		label = 'Email',
		hint,
		error,
		required = false,
		disabled = false,
		value = $bindable(''),
		options = []
	}: {
		kind?: 'text' | 'password' | 'select';
		label?: string;
		hint?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		value?: string;
		options?: SelectOption[];
	} = $props();
</script>

<div class="max-w-sm">
	<Field {label} {hint} {error} {required}>
		{#snippet children(control)}
			{#if kind === 'password'}
				<PasswordInput
					{control}
					bind:value
					{disabled}
					autocomplete="current-password"
					showLabel="Show password"
					hideLabel="Hide password"
				/>
			{:else if kind === 'select'}
				<Select {control} {options} bind:value {disabled} placeholder="Choose a zone" />
			{:else}
				<TextInput
					{control}
					bind:value
					{disabled}
					type="email"
					autocomplete="email"
					placeholder="you@example.com"
				/>
			{/if}
		{/snippet}
	</Field>
</div>
