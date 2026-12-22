<script lang="ts">
	// Cancel an event (F6 c5, C23): a page of its own, not a dialog, because it cannot be undone.
	// It says how many paid orders go back, asks for the reason buyers will read, and for the
	// event's name typed in. The form works without JavaScript; the server checks both fields.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import { REASON_MAX } from '../reason.js';
	import type { CancelFailure } from './reason.js';

	let { data, form }: PageProps = $props();
	const failure = $derived((form ?? undefined) as CancelFailure | undefined);
	const title = $derived(m.admin_event_cancel_title({ name: data.event.name }));
	let busy = $state(false);

	const submit: SubmitFunction = () => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>{title} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page max-w-[40rem] pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] break-words uppercase"
	>
		{title}
	</h1>
	<p class="mt-3 text-lg text-muted">{m.admin_event_cancel_body()}</p>
	<p class="mt-6 border-y-2 border-line-strong py-4 font-bold" data-orders={data.orders}>
		{data.orders === null
			? m.admin_cancel_orders_unknown()
			: m.admin_cancel_orders({
					orders: new Intl.NumberFormat(getLocale()).format(data.orders)
				})}
	</p>

	<form method="POST" use:enhance={submit} class="mt-8 flex flex-col gap-5">
		{#if failure?.failure === 'not_cancellable'}
			<p role="alert" class="font-medium text-danger">{m.admin_cancel_not_cancellable()}</p>
		{:else if failure?.failure === 'unavailable'}
			<p role="alert" class="font-medium text-danger">{m.auth_error_unavailable()}</p>
		{/if}
		<Field
			label={m.admin_unpublish_reason()}
			hint={m.admin_cancel_reason_hint()}
			error={failure?.fields.includes('reason') ? m.admin_unpublish_reason_error() : undefined}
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
		<Field
			label={m.admin_cancel_name()}
			hint={m.admin_cancel_name_hint({ name: data.event.name })}
			error={failure?.fields.includes('name') ? m.admin_cancel_name_error() : undefined}
			required
		>
			{#snippet children(control)}
				<TextInput
					{control}
					name="name"
					autocomplete="off"
					spellcheck={false}
					value={failure?.name ?? ''}
				/>
			{/snippet}
		</Field>
		<div class="flex flex-wrap gap-3">
			<Button type="submit" loading={busy}>{m.admin_cancel_confirm()}</Button>
			<Button href={resolve(localizeHref(`/admin/events/${data.event.id}`) as Href)} variant="ghost"
				>{m.admin_cancel_keep()}</Button
			>
		</div>
	</form>
</div>
