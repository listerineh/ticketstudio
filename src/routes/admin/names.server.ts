import type { createGateway } from '#lib/server/gateway.js';

/**
 * The names of a page's events, for lists from services that know only their ids. C21 reads one
 * event at a time, so a page asks for each of its events once, together. One that does not load
 * has no name, and its row still shows.
 */
export async function eventNames(
	gateway: Pick<ReturnType<typeof createGateway>, 'adminEvent'>,
	token: string,
	ids: (string | null)[]
): Promise<Map<string, string>> {
	const names = new Map<string, string>();
	const wanted = [...new Set(ids)].filter((id) => id !== null);
	await Promise.all(
		wanted.map(async (id) => {
			const found = await gateway.adminEvent(token, id);
			if (found.ok) names.set(id, found.value.name);
			else if (found.error.kind !== 'not_found')
				console.error(`event name unavailable (${found.error.code}, ${found.error.requestId})`);
		})
	);
	return names;
}
