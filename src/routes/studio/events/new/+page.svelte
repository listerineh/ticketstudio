<script lang="ts">
	// The wizard's first step (T5): the details make the draft. A plain form, so it works without
	// JavaScript; with it, the post stays on the page until the draft exists.
	import type { Path } from '$app/types';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import DetailsFields from '#lib/studio/DetailsFields.svelte';
	import StepResult from '#lib/studio/StepResult.svelte';
	import WizardSteps from '#lib/studio/WizardSteps.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let busy = $state(false);
	const empty = { name: '', date: '', time: '', description: '' };
	const values = $derived(form?.values ?? empty);
	const issues = $derived(form?.failure === 'invalid' ? form.issues : []);
</script>

<svelte:head>
	<title>{m.wizard_new_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6">
	<Button href={resolve(localizeHref('/studio') as Path)} variant="ghost">{m.studio_back()}</Button>
	<h1
		class="mt-4 mb-8 font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.wizard_new_title()}
	</h1>
	<div class="grid gap-10 lg:grid-cols-[16rem_1fr]">
		<WizardSteps draft={null} current="details" />
		<form
			method="POST"
			class="flex flex-col gap-8"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<h2 class="font-display text-3xl uppercase">{m.wizard_step_details()}</h2>
			<DetailsFields {values} {issues} />
			<StepResult failure={form?.failure} />
			<div><Button type="submit" loading={busy}>{m.wizard_create()}</Button></div>
		</form>
	</div>
</div>
