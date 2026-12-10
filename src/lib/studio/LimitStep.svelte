<script lang="ts">
	// The limit step (T5, R2): two radio cards, nothing chosen for the business, and for "several"
	// the stepper (1–10). Without JavaScript the stepper cannot count, so a plain list of the
	// numbers stands in for it; with JavaScript a hidden field posts the stepper's number.
	import { onMount } from 'svelte';
	import type { Limits } from '#lib/api/schemas.js';
	import Field from '#lib/components/field/Field.svelte';
	import { QuantityStepper } from '#lib/components/quantity-stepper/index.js';
	import { RadioCards, type RadioCardOption } from '#lib/components/radio-cards/index.js';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';
	import { m } from '#lib/paraglide/messages.js';
	import { STUDIO_MAX_PER_ORDER } from './wizard.js';

	let {
		saved,
		values,
		issue
	}: {
		/** The draft's limit, if one was chosen before. */
		saved: Limits | undefined;
		/** What was posted, when the action refused it. */
		values?: { limit: string; maxPerOrder: string };
		issue?: 'choose' | 'max';
	} = $props();

	const options: RadioCardOption[] = [
		{
			value: 'one_per_account',
			label: m.wizard_limit_one(),
			description: m.wizard_limit_one_hint()
		},
		{
			value: 'per_order',
			label: m.wizard_limit_per_order(),
			description: m.wizard_limit_per_order_hint()
		}
	];
	const fromSaved = (l: Limits | undefined) =>
		!l ? '' : 'onePerAccount' in l ? 'one_per_account' : 'per_order';
	const clamp = (n: number) => Math.min(Math.max(Math.round(n) || 1, 1), STUDIO_MAX_PER_ORDER);

	// svelte-ignore state_referenced_locally
	let choice = $state(values?.limit ?? fromSaved(saved));
	// svelte-ignore state_referenced_locally
	let max = $state(
		clamp(Number(values?.maxPerOrder) || (saved && 'maxPerOrder' in saved ? saved.maxPerOrder : 4))
	);
	let js = $state(false);
	onMount(() => (js = true));
	const numbers = Array.from({ length: STUDIO_MAX_PER_ORDER }, (_, i) => i + 1);
</script>

<div class="flex max-w-xl flex-col gap-6">
	<RadioCards
		legend={m.wizard_limit_legend()}
		hint={m.wizard_limit_hint()}
		name="limit"
		{options}
		bind:value={choice}
		required
	/>
	{#if issue === 'choose'}
		<p role="alert" class="font-semibold text-danger">{m.wizard_limit_choose()}</p>
	{/if}
	{#if js}
		{#if choice === 'per_order'}
			<QuantityStepper
				label={m.wizard_limit_max()}
				bind:value={max}
				min={1}
				max={STUDIO_MAX_PER_ORDER}
				lessLabel={m.stepper_less()}
				moreLabel={m.stepper_more()}
				hint={issue === 'max' ? m.wizard_limit_max_issue({ max: STUDIO_MAX_PER_ORDER }) : undefined}
			/>
			<input type="hidden" name="maxPerOrder" value={max} />
		{/if}
	{:else}
		<Field
			label={m.wizard_limit_max()}
			error={issue === 'max' ? m.wizard_limit_max_issue({ max: STUDIO_MAX_PER_ORDER }) : undefined}
		>
			{#snippet children(control)}
				<select
					id={control.id}
					name="maxPerOrder"
					aria-describedby={control.describedby}
					aria-invalid={control.invalid || undefined}
					class="{inputClasses(control.invalid)} w-32"
				>
					{#each numbers as n (n)}<option value={n} selected={n === max}>{n}</option>{/each}
				</select>
			{/snippet}
		</Field>
	{/if}
</div>
