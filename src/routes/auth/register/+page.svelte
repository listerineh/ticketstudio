<script lang="ts">
	import type { Href } from '#lib/href.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { PasswordInput } from '#lib/components/password-input/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import AuthError from '../AuthError.svelte';
	import { authMessage } from '../messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);

	const loginHref = $derived(
		resolve(
			(localizeHref('/auth/login') +
				(data.next ? `?next=${encodeURIComponent(data.next)}` : '')) as Href
		)
	);
</script>

<svelte:head><title>{m.auth_register_title()} · {m.app_name()}</title></svelte:head>

<h1 class="font-display text-display-m leading-[var(--leading-display)] uppercase">
	{m.auth_register_title()}
</h1>
<p class="mt-2 text-muted">{m.auth_buyer_note()}</p>

<form
	method="POST"
	class="mt-6 flex flex-col gap-5"
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			await update({ reset: false });
			submitting = false;
		};
	}}
>
	{#if form?.error}<AuthError message={authMessage[form.error]()} />{/if}
	<input type="hidden" name="next" value={data.next ?? ''} />
	<Field
		label={m.auth_email()}
		required
		error={form?.emailError ? m.auth_error_email() : undefined}
	>
		{#snippet children(control)}
			<TextInput
				{control}
				name="email"
				type="email"
				autocomplete="email"
				inputmode="email"
				value={form?.email ?? ''}
			/>
		{/snippet}
	</Field>
	<Field
		label={m.auth_password()}
		hint={m.auth_password_hint()}
		required
		error={form?.passwordError ? m.auth_error_password() : undefined}
	>
		{#snippet children(control)}
			<PasswordInput
				{control}
				name="password"
				autocomplete="new-password"
				minlength={12}
				maxlength={128}
				showLabel={m.auth_show_password()}
				hideLabel={m.auth_hide_password()}
			/>
		{/snippet}
	</Field>
	<Button type="submit" full loading={submitting}>{m.auth_submit_register()}</Button>
</form>

<p class="mt-6 text-muted">
	{m.auth_have_account()}
	<a href={loginHref} class="font-semibold text-text underline underline-offset-4"
		>{m.auth_submit_login()}</a
	>
</p>
