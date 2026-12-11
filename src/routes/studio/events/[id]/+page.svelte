<script lang="ts">
	// An event's page in the Studio once it is no longer a draft (T7, F3 slice e). What a business
	// checks after publishing: status, date, venue and tickets left; the public link, to copy or
	// share; and, while it is on sale, the details that may still change (C11). Status is said in
	// a badge's words and shape, never by colour alone. Without JavaScript the link is there to
	// select and the details save with their button; with it they also save themselves after a
	// pause, as the wizard's steps do (d4), and Copy and Share appear.
	import type { Path } from '$app/types';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Badge } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { Toaster, toaster } from '#lib/components/toast/index.js';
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
	const link = (path: string) => resolve(localizeHref(path) as Path);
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

	// Copy and Share need the browser; the share sheet only where the system has one.
	let canCopy = $state(false);
	let canShare = $state(false);
	onMount(() => {
		canCopy = Boolean(navigator.clipboard?.writeText);
		canShare = typeof navigator.share === 'function';
	});
	async function copy() {
		try {
			await navigator.clipboard.writeText(data.publicUrl);
			toaster.show({ tone: 'success', title: m.studio_event_copied() });
		} catch {
			toaster.show({ tone: 'error', title: m.studio_event_copy_failed() });
		}
	}
	async function share() {
		try {
			await navigator.share({ title: event.name, url: data.publicUrl });
		} catch {
			// Closing the sheet is not an error worth saying.
		}
	}
</script>

<svelte:head>
	<title>{event.name} · {m.nav_studio()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- No data preloading: the details must be read at the version they have when the page opens. -->
<div
	class="mx-auto flex max-w-3xl flex-col gap-10 px-4 pt-8 pb-16 sm:px-6"
	data-sveltekit-preload-data="off"
>
	<div class="flex flex-col items-start gap-4">
		<Button href={link('/studio')} variant="ghost">{m.studio_back()}</Button>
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
	</div>

	<dl class="grid gap-x-6 gap-y-4 border-y-2 border-line-strong py-5 sm:grid-cols-[12rem_1fr]">
		<dt class="font-semibold">{m.wizard_review_when()}</dt>
		<dd>{eventDate(event.startsAt, locale)}</dd>
		<dt class="font-semibold">{m.wizard_review_where()}</dt>
		<dd>{event.venue ? `${event.venue.name}, ${event.venue.city}` : '—'}</dd>
		{#if onSale}
			<dt class="font-semibold">{m.studio_event_left()}</dt>
			<dd class="numeric font-bold">
				{#if data.left === null}
					<span aria-hidden="true">—</span><span class="sr-only">{m.studio_left_unknown()}</span>
				{:else}
					{m.studio_left({ left: count(data.left), capacity: count(event.capacity) })}
				{/if}
			</dd>
		{/if}
	</dl>

	{#if onSale}
		<section aria-labelledby="event-share" class="flex flex-col gap-4">
			<h2 id="event-share" class="font-display text-2xl uppercase">{m.studio_event_share()}</h2>
			<p class="text-sm text-muted">{m.studio_event_share_hint()}</p>
			<p
				class="border-[length:var(--border-width)] border-line bg-ground-raised p-3 font-mono text-sm break-all select-all"
				data-public-url
			>
				{data.publicUrl}
			</p>
			<div class="flex flex-wrap gap-3">
				{#if canCopy}
					<Button type="button" onclick={copy}>{m.studio_event_copy()}</Button>
				{/if}
				{#if canShare}
					<Button type="button" variant="outline" onclick={share}
						>{m.studio_event_share_button()}</Button
					>
				{/if}
				<Button href={link(`/events/${event.slug}`)} variant="ghost"
					>{m.studio_event_public_page()}</Button
				>
			</div>
		</section>

		<section aria-labelledby="event-details" class="flex flex-col gap-6">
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

<Toaster dismissLabel={m.toast_dismiss()} />
