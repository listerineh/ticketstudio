<script lang="ts">
	// One step of an event's wizard (T5): the step list, then the step. Each step is a plain form
	// that saves the draft at the version it was read at and goes on to the next step, so it
	// works without JavaScript; with it, a refusal stays on the page with what was typed, and the
	// step saves itself after a pause (d4). Leaving the step saves what waits first.
	import type { Path } from '$app/types';
	import { page } from '$app/state';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import DetailsFields from '#lib/studio/DetailsFields.svelte';
	import LayoutStep from '#lib/studio/LayoutStep.svelte';
	import LimitStep from '#lib/studio/LimitStep.svelte';
	import PricesStep from '#lib/studio/PricesStep.svelte';
	import ReviewStep from '#lib/studio/ReviewStep.svelte';
	import SaveStatus from '#lib/studio/SaveStatus.svelte';
	import { Autosave } from '#lib/studio/autosave.svelte.js';
	import StepResult from '#lib/studio/StepResult.svelte';
	import WizardSteps from '#lib/studio/WizardSteps.svelte';
	import { stepName } from '#lib/studio/step-names.js';
	import { WIZARD_STEPS, localParts } from '#lib/studio/wizard.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);

	const draft = $derived(data.draft);
	const step = $derived(data.step);
	const saved = $derived({
		name: draft.name,
		...localParts(draft.startsAt),
		description: draft.description ?? ''
	});
	const detailsValues = $derived(
		form && form.failure !== 'limit' && 'values' in form && form.values ? form.values : saved
	);
	const detailsIssues = $derived(form?.failure === 'invalid' ? form.issues : []);
	const limitValues = $derived(form?.failure === 'limit' ? form.values : undefined);
	const limitIssue = $derived(form?.failure === 'limit' ? form.issue : undefined);
	const buildIssues = $derived(form?.failure === 'build' ? form.issues : []);
	const buildValues = $derived(form && 'venue' in form ? form.venue : undefined);
	const priceIssues = $derived(form?.failure === 'prices' ? form.issues : []);
	const priceValues = $derived(form && 'prices' in form ? form.prices : undefined);

	// A new saver for each step read: its version is the one this page was read at.
	const saver = $derived(new Autosave(draft.version));

	beforeNavigate(({ cancel, to, type, willUnload }) => {
		if (!saver.unsaved || type === 'form' || willUnload || !to) return;
		cancel();
		// `to.url` is where the router was already going, base path and all: resolving it again
		// would add the base twice.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void saver.flush().then(() => goto(to.url, { refreshAll: true }));
	});
	$effect(() => {
		// Closing the tab or the phone putting it away: send what waits, even as the page goes.
		const leaving = () => void saver.flush(true);
		window.addEventListener('pagehide', leaving);
		return () => window.removeEventListener('pagehide', leaving);
	});

	const submit: SubmitFunction = async ({ formData }) => {
		busy = true;
		// "Save and continue" goes after any autosave that is out, at the version it left.
		await saver.settle();
		formData.set('version', String(saver.version));
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>{stepName(step)} · {draft.name} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- No data preloading here: each step must read the draft at the version it has when it opens,
     not the one it had when a link was hovered or pressed (an autosave may save in between). -->
<div class="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6" data-sveltekit-preload-data="off">
	<Button href={resolve(localizeHref('/studio') as Path)} variant="ghost">{m.studio_back()}</Button>
	<h1
		class="mt-4 mb-8 font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{draft.name}
	</h1>
	<div class="grid gap-10 lg:grid-cols-[16rem_1fr]">
		<WizardSteps {draft} current={step} />
		<section aria-labelledby="step-title" class="flex flex-col gap-8">
			<div class="flex flex-col gap-1">
				<p class="text-sm text-muted">
					{m.wizard_step_of({ n: WIZARD_STEPS.indexOf(step) + 1, total: WIZARD_STEPS.length })}
				</p>
				<h2 id="step-title" class="font-display text-3xl uppercase">{stepName(step)}</h2>
			</div>

			{#if step !== 'review'}
				<!-- After a refused "Save and continue" the step's own message says it, once. -->
				<SaveStatus
					state={form?.failure === 'conflict' && saver.state === 'conflict' ? 'idle' : saver.state}
					reloadHref={page.url.pathname}
				/>
			{/if}
			{#if step === 'details'}
				<form
					method="POST"
					action="?/details"
					class="flex flex-col gap-8"
					use:enhance={submit}
					{@attach saver.watch}
				>
					<DetailsFields values={detailsValues} issues={detailsIssues} />
					<input type="hidden" name="version" value={saver.version} />
					<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
					<div><Button type="submit" loading={busy}>{m.wizard_save_continue()}</Button></div>
				</form>
			{:else if step === 'limit'}
				<!-- novalidate: the server says "choose one" in the page's language, with and without
				     JavaScript, instead of the browser's own bubble. -->
				<form
					method="POST"
					action="?/limit"
					novalidate
					class="flex flex-col gap-8"
					use:enhance={submit}
					{@attach saver.watch}
				>
					<LimitStep saved={draft.limits} values={limitValues} issue={limitIssue} />
					<input type="hidden" name="version" value={saver.version} />
					<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
					<div><Button type="submit" loading={busy}>{m.wizard_save_continue()}</Button></div>
				</form>
			{:else if step === 'review'}
				<ReviewStep
					{draft}
					locale={getLocale()}
					{submit}
					{busy}
					failure={form?.failure === 'confirm' || form?.failure === 'incomplete'
						? form.failure
						: undefined}
					incomplete={form?.failure === 'incomplete' ? form.steps : []}
				/>
				<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
			{:else if step === 'layout' && data.step === 'layout'}
				<LayoutStep
					{draft}
					venues={data.venues}
					layout={data.layout}
					locale={getLocale()}
					{submit}
					{busy}
					{saver}
					copyRefused={form?.failure === 'copy'}
					{buildIssues}
					{buildValues}
				/>
				<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
			{:else if step === 'prices'}
				<PricesStep {draft} {submit} {busy} {saver} issues={priceIssues} values={priceValues} />
				<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
			{/if}
		</section>
	</div>
</div>
