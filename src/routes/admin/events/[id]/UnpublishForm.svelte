<script lang="ts">
	// Unpublish's form (C22), in the dialog and on its own page for a visitor without JavaScript.
	// It posts to the unpublish page's action either way; with JavaScript the answer comes back
	// here, so a refusal shows in place and a success goes to the event's page, which says so.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { REASON_MAX, type UnpublishFailure, unpublishPath } from './reason.js';

	let {
		id,
		failure: initial,
		onclose,
		cancelHref
	}: {
		id: string;
		/** A refusal from a post without JavaScript (the page's `form`). */
		failure?: UnpublishFailure;
		/** In the dialog: closes it, on Keep it or once done. */
		onclose?: () => void;
		/** On its own page: back to the event. */
		cancelHref?: string;
	} = $props();

	// The page's refusal first; a refusal from an enhanced post replaces it.
	let answered = $state<UnpublishFailure | undefined>();
	const failure = $derived(answered ?? initial);
	let busy = $state(false);

	const submit: SubmitFunction = ({ formData }) => {
		busy = true;
		const reason = formData.get('reason')?.toString() ?? '';
		return async ({ result }) => {
			busy = false;
			if (result.type === 'redirect') {
				onclose?.();
				// The action's own redirect: already a localized path in this app.
				// eslint-disable-next-line svelte/no-navigation-without-resolve
				await goto(result.location, { invalidateAll: true });
			} else if (result.type === 'failure') {
				answered = result.data as UnpublishFailure;
			} else {
				answered = { failure: 'unavailable', reason };
			}
		};
	};
</script>

<form
	method="POST"
	action={resolve(localizeHref(unpublishPath(id)) as Href)}
	use:enhance={submit}
	class="flex flex-col gap-5"
>
	{#if failure?.failure === 'not_published'}
		<p role="alert" class="font-medium text-danger">{m.admin_unpublish_not_published()}</p>
	{:else if failure?.failure === 'unavailable'}
		<p role="alert" class="font-medium text-danger">{m.auth_error_unavailable()}</p>
	{/if}
	<Field
		label={m.admin_unpublish_reason()}
		hint={m.admin_unpublish_reason_hint()}
		error={failure?.failure === 'invalid' ? m.admin_unpublish_reason_error() : undefined}
		required
	>
		{#snippet children(control)}
			<textarea
				id={control.id}
				name="reason"
				rows="4"
				maxlength={REASON_MAX}
				required
				aria-invalid={control.invalid || undefined}
				aria-describedby={control.describedby}
				class="{inputClasses(control.invalid)} h-auto py-3">{failure?.reason ?? ''}</textarea
			>
		{/snippet}
	</Field>
	<div class="flex flex-wrap gap-3">
		<Button type="submit" disabled={busy}>{m.admin_unpublish_confirm()}</Button>
		{#if onclose}
			<Button type="button" variant="ghost" onclick={onclose}>{m.admin_unpublish_cancel()}</Button>
		{:else if cancelHref}
			<Button href={cancelHref} variant="ghost">{m.admin_unpublish_cancel()}</Button>
		{/if}
	</div>
</form>
