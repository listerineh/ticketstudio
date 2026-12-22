<script lang="ts">
	// An event's page in the Studio once it is no longer a draft (T7, F3 slice e). What a business
	// checks after publishing: status, date, venue and tickets left; the public link, to copy or
	// share; and, while it is on sale, the details that may still change (C11). Status is said in
	// a badge's words and shape, never by colour alone. Without JavaScript the link is there to
	// select and the details save with their button; with it they also save themselves after a
	// pause, as the wizard's steps do (d4), and Copy and Share appear.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Badge } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { ShareLink } from '#lib/components/share/index.js';
	import { eventDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import DetailsFields from '#lib/studio/DetailsFields.svelte';
	import SaveStatus from '#lib/studio/SaveStatus.svelte';
	import StepResult from '#lib/studio/StepResult.svelte';
	import { Autosave } from '#lib/studio/autosave.svelte.js';
	import { localParts } from '#lib/studio/wizard.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);

	const event = $derived(data.event);
	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	const count = (n: number) => new Intl.NumberFormat(locale).format(n);
	const onSale = $derived(event.status === 'published');

	const saved = $derived({
		name: event.name,
		...localParts(event.startsAt),
		description: event.description
	});
	const values = $derived(form && 'values' in form && form.values ? form.values : saved);
	const issues = $derived(form?.failure === 'invalid' ? form.issues : []);

	// A new saver for each read of the event: its version is the one this page was read at.
	const saver = $derived(new Autosave(event.version));
	beforeNavigate(({ cancel, to, type, willUnload }) => {
		if (!saver.unsaved || type === 'form' || willUnload || !to) return;
		cancel();
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void saver.flush().then(() => goto(to.url, { refreshAll: true }));
	});
	$effect(() => {
		const leaving = () => void saver.flush(true);
		window.addEventListener('pagehide', leaving);
		return () => window.removeEventListener('pagehide', leaving);
	});
	const submit: SubmitFunction = async ({ formData }) => {
		busy = true;
		await saver.settle();
		formData.set('version', String(saver.version));
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>{event.name} · {m.nav_studio()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- No data preloading: the details must be read at the version they have when the page opens. -->
<div class="page-narrow flex flex-col gap-10 pt-8 pb-16" data-sveltekit-preload-data="off">
	<div class="flex flex-col items-start gap-4">
		<Badge tone={onSale ? 'green' : 'neutral'}>
			{onSale ? m.studio_status_published() : m.studio_status_cancelled()}
		</Badge>
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
		>
			{event.name}
		</h1>
		<p class="max-w-[60ch] text-lg">
			{onSale ? m.studio_event_on_sale() : m.studio_event_cancelled()}
		</p>
		{#if event.cancellation}
			<div class="max-w-[60ch]" data-cancellation>
				<p class="text-sm text-muted">
					{m.studio_event_cancelled_why({ date: eventDate(event.cancellation.at, locale) })}
				</p>
				<p class="mt-1 text-lg font-semibold break-words whitespace-pre-line">
					{event.cancellation.reason}
				</p>
			</div>
		{/if}
	</div>

	<!--
		From 1024 px (desktop pass C2, C4) the details form is the main column, at a form's measure,
		and beside it the facts, Share and the links stay in view while the form scrolls. The aside
		comes first in the HTML, so a phone keeps the facts and Share above the form; on a wide
		screen it moves to the right. A cancelled event has no form: the facts alone.
	-->
	<div class={onSale ? 'split' : 'max-w-[40rem]'}>
		<div class={onSale ? 'split-aside flex flex-col gap-10 lg:order-2' : ''}>
			<dl
				class="grid gap-x-6 gap-y-4 border-y-2 border-line-strong py-5 sm:grid-cols-[12rem_1fr] lg:grid-cols-[8rem_1fr]"
			>
				<dt class="font-semibold">{m.wizard_review_when()}</dt>
				<dd>{eventDate(event.startsAt, locale)}</dd>
				<dt class="font-semibold">{m.wizard_review_where()}</dt>
				<dd>{event.venue ? `${event.venue.name}, ${event.venue.city}` : '—'}</dd>
				{#if onSale}
					<dt class="font-semibold">{m.studio_event_left()}</dt>
					<dd class="numeric font-bold">
						{#if data.left === null}
							<span aria-hidden="true">—</span><span class="sr-only">{m.studio_left_unknown()}</span
							>
						{:else}
							{m.studio_left({ left: count(data.left), capacity: count(event.capacity) })}
						{/if}
					</dd>
				{/if}
			</dl>

			<!-- A cancelled event keeps its numbers, so the link stays. -->
			<div class={onSale ? '' : 'mt-6'}>
				<Button href={link(`/studio/events/${event.id}/sales`)} variant="outline"
					>{m.studio_event_sales()}</Button
				>
			</div>

			{#if onSale}
				<section aria-labelledby="event-share" class="flex flex-col gap-4">
					<h2 id="event-share" class="font-display text-2xl uppercase">{m.studio_event_share()}</h2>
					<p class="text-sm text-muted">{m.studio_event_share_hint()}</p>
					<ShareLink url={data.publicUrl} title={event.name}>
						{#snippet actions()}
							<Button href={link(`/events/${event.slug}`)} variant="ghost"
								>{m.studio_event_public_page()}</Button
							>
							<Button href={link(`/studio/events/${event.id}/referrals`)} variant="outline"
								>{m.studio_event_referrals()}</Button
							>
							<Button href={link(`/studio/events/${event.id}/referrals/results`)} variant="ghost"
								>{m.studio_event_referral_results()}</Button
							>
						{/snippet}
					</ShareLink>
				</section>
			{/if}
		</div>

		{#if onSale}
			<section aria-labelledby="event-details" class="flex max-w-[40rem] flex-col gap-6">
				<div class="flex flex-col gap-2">
					<h2 id="event-details" class="font-display text-2xl uppercase">
						{m.studio_event_details()}
					</h2>
					<p class="max-w-[60ch] text-muted">{m.studio_event_details_hint()}</p>
				</div>
				<SaveStatus
					state={form?.failure === 'conflict' && saver.state === 'conflict' ? 'idle' : saver.state}
					reloadHref={page.url.pathname}
				/>
				<form
					method="POST"
					action="?/details"
					class="flex flex-col gap-8"
					use:enhance={submit}
					{@attach saver.watch}
				>
					<DetailsFields {values} {issues} />
					<input type="hidden" name="version" value={saver.version} />
					<StepResult failure={form?.failure} reloadHref={page.url.pathname} />
					{#if form && 'saved' in form}
						<p role="status" class="font-semibold">{m.wizard_autosave_saved()}</p>
					{/if}
					<div><Button type="submit" loading={busy}>{m.studio_event_save()}</Button></div>
				</form>
			</section>
		{/if}
	</div>
</div>
