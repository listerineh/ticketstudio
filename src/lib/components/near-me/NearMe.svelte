<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { LocateFixed } from '@lucide/svelte';
	import { Button } from '../button/index.js';
	import {
		POSITION_OPTIONS,
		type LocateFailure,
		failureOf,
		nearParam
	} from '#lib/discovery/near.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		city
	}: {
		/** The city listed now, where "Back to" leads from near mode; null for every city. */
		city: string | null;
	} = $props();

	// Near me needs the browser's position, so the button exists only once the page runs and
	// the browser can locate it: without JavaScript the list stays by city (D2) and says nothing.
	let ready = $state(false);
	let locating = $state(false);
	let failure = $state<LocateFailure | null>(null);

	onMount(() => {
		ready = 'geolocation' in navigator;
	});

	// Asked once per tap, never before (decision 5). Only the rounded point leaves the page.
	function locate() {
		locating = true;
		failure = null;
		navigator.geolocation.getCurrentPosition(
			(position) => {
				const point = nearParam({
					lat: position.coords.latitude,
					lng: position.coords.longitude
				});
				const query = new URLSearchParams(city ? { near: point, city } : { near: point });
				locating = false;
				// eslint-disable-next-line svelte/no-navigation-without-resolve
				void goto(`?${query}`);
			},
			(err) => {
				locating = false;
				failure = failureOf(err.code);
			},
			POSITION_OPTIONS
		);
	}
</script>

{#if ready}
	<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
		<Button variant="outline" icon={LocateFixed} loading={locating} onclick={locate}>
			{failure === 'unavailable' ? m.near_retry() : m.near_me()}
		</Button>
		<p role="status" class="text-sm text-muted">
			{#if locating}
				{m.near_locating()}
			{:else if failure === 'denied'}
				{m.near_denied()}
			{:else if failure === 'unavailable'}
				{m.near_unavailable()}
			{/if}
		</p>
	</div>
{/if}
