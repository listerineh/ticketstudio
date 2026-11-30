import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { RequestHandler } from './$types';

const EventId = z.uuid();

/**
 * Seat states for the event page, which is cached at the edge: availability never is. The
 * page passes the event's id (it already has it), so this costs one gateway call.
 */
export const GET: RequestHandler = async ({ url, fetch }) => {
	const id = EventId.safeParse(url.searchParams.get('event'));
	if (!id.success) error(400, 'bad event id');
	const result = await gatewayFor(fetch).availability(id.data);
	if (!result.ok) error(result.error.kind === 'not_found' ? 404 : 503, result.error.code);
	return json(result.value, { headers: { 'cache-control': 'no-store' } });
};
