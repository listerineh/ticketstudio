import { error, json } from '@sveltejs/kit';
import { UUID } from '../../filters.js';
import { readRefunds } from '../event.server.js';
import type { RequestHandler } from './$types';

/**
 * A cancelled event's refund counts (C23), for its page to follow without reading the event and
 * its history again. The admin layout does not cover an endpoint, so it checks the role itself.
 */
export const GET: RequestHandler = async (event) => {
	const { session } = event.locals;
	if (!session) error(401, 'unauthorized');
	if (!session.roles.includes('admin')) error(403, 'forbidden');
	if (!UUID.test(event.params.id)) error(404, 'not_found');
	const counts = await readRefunds(event, event.params.id);
	if (!counts) error(503, 'unavailable');
	return json(counts, { headers: { 'cache-control': 'private, no-store' } });
};
