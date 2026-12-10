<script lang="ts">
	// The review (T5): what a buyer will see once the event is published, from the draft as saved,
	// and what is still to do, each with a link to its step.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import type { EventDraft } from '#lib/api/schemas.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { placesOf } from './layout.js';
	import { stepName } from './step-names.js';
	import { WIZARD_STEPS, stepDone } from './wizard.js';

	let { draft, locale }: { draft: EventDraft; locale: string } = $props();

	const missing = $derived(WIZARD_STEPS.filter((s) => s !== 'review' && !stepDone(draft, s)));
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
		resolve(localizeHref(`/studio/events/${draft.id}/edit/${step}`) as Path);
</script>

<div class="flex max-w-2xl flex-col gap-8">
	<p class="text-lg text-muted">{m.wizard_review_intro()}</p>

	<dl class="grid gap-x-6 gap-y-4 sm:grid-cols-[12rem_1fr]">
		<dt class="font-semibold">{m.wizard_review_when()}</dt>
		<dd>{eventDate(draft.startsAt, locale)}</dd>
		<dt class="font-semibold">{m.wizard_review_where()}</dt>
		<dd>{draft.venue ? `${draft.venue.name}, ${draft.venue.city}` : '—'}</dd>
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
		<p class="max-w-[60ch] font-semibold">{m.wizard_review_ready()}</p>
	{/if}
</div>
