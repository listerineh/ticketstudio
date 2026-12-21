<script lang="ts">
	// The review (T5, T7): what a buyer will see once the event is published, from the draft as
	// saved, and what is still to do, each with a link to its step. With nothing left, the form
	// that publishes: what locks and what stays are said first, and a box must be ticked to say
	// it was read. A plain form, so it publishes without JavaScript too; `novalidate` so an
	// unticked box is said by the server in the page's language, not by the browser's bubble.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { Checkbox } from '#lib/components/checkbox/index.js';
	import type { EventDraft } from '#lib/api/schemas.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { placesOf } from './layout.js';
	import { stepName } from './step-names.js';
	import { WIZARD_STEPS, stepDone } from './wizard.js';

	let {
		draft,
		locale,
		submit,
		busy = false,
		failure,
		incomplete = []
	}: {
		draft: EventDraft;
		locale: string;
		/** The wizard's submit: it waits for a pending autosave and posts the version it got. */
		submit: SubmitFunction;
		busy?: boolean;
		/** Why the last publish was refused: the box not ticked, or steps catalog says are missing. */
		failure?: 'confirm' | 'incomplete';
		incomplete?: string[];
	} = $props();

	const missing = $derived(
		WIZARD_STEPS.filter((s) => s !== 'review' && (!stepDone(draft, s) || incomplete.includes(s)))
	);
	const blocks = $derived(
		draft.seatMap && 'blocks' in draft.seatMap
			? draft.seatMap.blocks.map((b) => ({
					name: b.name,
					places: placesOf(b),
					price: b.priceCents
				}))
			: (draft.seatMap?.sections.map((s) => ({
					name: s.name,
					places: s.rows.reduce((n, r) => n + r.seats, 0),
					price: s.priceCents as number | undefined
				})) ?? [])
	);
	// One text node per line, so it reads (and is copied) as one: "70 places · $25".
	const detail = (b: { places: number; price: number | undefined }) =>
		`${m.wizard_places({ n: b.places })} · ${
			b.price === undefined ? m.wizard_price_missing() : money(b.price, draft.currency, locale)
		}`;
	const stepHref = (step: string) =>
		resolve(localizeHref(`/studio/events/${draft.id}/edit/${step}`) as Href);
</script>

<div class="flex max-w-2xl flex-col gap-8">
	<p class="text-lg text-muted">{m.wizard_review_intro()}</p>

	<dl class="grid gap-x-6 gap-y-4 sm:grid-cols-[12rem_1fr]">
		<dt class="font-semibold">{m.wizard_review_when()}</dt>
		<dd>{eventDate(draft.startsAt, locale)}</dd>
		<dt class="font-semibold">{m.wizard_review_where()}</dt>
		<dd>{draft.venue ? `${draft.venue.name}, ${draft.venue.city}` : '—'}</dd>
		<dt class="font-semibold">{m.wizard_review_location()}</dt>
		<dd>
			{#if draft.venue?.coordinates}{m.wizard_review_location_at({
					lat: String(draft.venue.coordinates.lat),
					lng: String(draft.venue.coordinates.lng)
				})}{:else}{m.wizard_review_location_none()}{/if}
		</dd>
		<dt class="font-semibold">{m.wizard_review_about()}</dt>
		<dd class="whitespace-pre-line">{draft.description || m.wizard_review_no_description()}</dd>
		<dt class="font-semibold">{m.wizard_review_tickets()}</dt>
		<dd>
			{#if blocks.length}
				<ul class="flex flex-col gap-1">
					{#each blocks as b (b.name)}
						<li>
							<span class="font-semibold">{b.name}</span>{` · ${detail(b)}`}
						</li>
					{/each}
				</ul>
			{:else}—{/if}
		</dd>
		<dt class="font-semibold">{m.wizard_review_limit()}</dt>
		<dd>
			{#if !draft.limits}—{:else if 'onePerAccount' in draft.limits}{m.wizard_limit_value_one()}{:else}{m.wizard_limit_value_max(
					{ n: draft.limits.maxPerOrder }
				)}{/if}
		</dd>
	</dl>

	{#if missing.length}
		<section
			aria-labelledby="review-missing"
			class="flex flex-col gap-3 border-l-4 border-line-strong pl-3"
		>
			<h2 id="review-missing" class="font-display text-2xl uppercase">
				{m.wizard_review_missing()}
			</h2>
			{#if failure === 'incomplete'}
				<p role="alert" class="font-semibold">{m.wizard_publish_incomplete()}</p>
			{/if}
			<ul class="flex flex-col gap-2">
				{#each missing as step (step)}
					<li>
						<a href={stepHref(step)} class="font-semibold underline underline-offset-4"
							>{m.wizard_review_go({ step: stepName(step) })}</a
						>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<form
			method="POST"
			action="?/publish"
			novalidate
			aria-labelledby="review-publish"
			class="flex flex-col gap-6 border-[length:var(--border-width)] border-line-strong p-5"
			use:enhance={submit}
		>
			<h2 id="review-publish" class="font-display text-2xl uppercase">
				{m.wizard_publish_title()}
			</h2>
			<p class="max-w-[60ch] font-semibold">{m.wizard_review_ready()}</p>
			<div class="flex max-w-[60ch] flex-col gap-2">
				<p>{m.wizard_publish_locks()}</p>
				<ul class="list-disc pl-6">
					<li>{m.wizard_publish_lock_layout()}</li>
					<li>{m.wizard_publish_lock_prices()}</li>
					<li>{m.wizard_publish_lock_limit()}</li>
				</ul>
				<p class="text-muted">{m.wizard_publish_stays()}</p>
			</div>
			<input type="hidden" name="version" value={draft.version} />
			<Checkbox
				label={m.wizard_publish_confirm()}
				name="confirm"
				required
				error={failure === 'confirm' ? m.wizard_publish_confirm_missing() : undefined}
			/>
			<div>
				<Button type="submit" variant="action" size="lg" loading={busy}
					>{m.wizard_publish_button()}</Button
				>
			</div>
		</form>
	{/if}
</div>
