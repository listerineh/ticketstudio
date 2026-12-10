<script lang="ts">
	// The details step's fields (T5): name, date and time in Ecuador, an optional description.
	// The page owns the form; this marks each field the action refused, with how to fix it.
	import { EVENT_DESCRIPTION_MAX, EVENT_NAME_MAX } from '#lib/api/event-limits.js';
	import Field from '#lib/components/field/Field.svelte';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';
	import { m } from '#lib/paraglide/messages.js';

	type Issue = 'name' | 'date' | 'past' | 'description';
	type Values = { name: string; date: string; time: string; description: string };

	let { values, issues = [] }: { values: Values; issues?: Issue[] } = $props();

	const has = (issue: Issue) => issues.includes(issue);
	const dateError = $derived(
		has('date') ? m.wizard_issue_date() : has('past') ? m.wizard_issue_past() : undefined
	);
</script>

<div class="flex max-w-xl flex-col gap-5">
	<Field
		label={m.wizard_name()}
		error={has('name') ? m.wizard_issue_name({ max: EVENT_NAME_MAX }) : undefined}
		required
	>
		{#snippet children(control)}
			<TextInput
				{control}
				name="name"
				value={values.name}
				maxlength={EVENT_NAME_MAX}
				autocomplete="off"
			/>
		{/snippet}
	</Field>
	<div class="grid gap-5 sm:grid-cols-2">
		<Field label={m.wizard_date()} error={dateError} required>
			{#snippet children(control)}
				<TextInput {control} type="date" name="date" value={values.date} />
			{/snippet}
		</Field>
		<Field label={m.wizard_time()} hint={m.wizard_time_hint()} error={dateError} required>
			{#snippet children(control)}
				<TextInput {control} type="time" name="time" value={values.time} />
			{/snippet}
		</Field>
	</div>
	<Field
		label={m.wizard_description()}
		hint={m.wizard_description_hint({ max: EVENT_DESCRIPTION_MAX })}
		error={has('description')
			? m.wizard_issue_description({ max: EVENT_DESCRIPTION_MAX })
			: undefined}
	>
		{#snippet children(control)}
			<textarea
				id={control.id}
				name="description"
				rows="5"
				maxlength={EVENT_DESCRIPTION_MAX}
				aria-invalid={control.invalid || undefined}
				aria-describedby={control.describedby}
				class="{inputClasses(control.invalid)} h-auto py-3">{values.description}</textarea
			>
		{/snippet}
	</Field>
</div>
