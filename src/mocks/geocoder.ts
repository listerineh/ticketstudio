/**
 * The mock's Nominatim (F4 b5): a few places in Ecuador, answered in Nominatim's `jsonv2`
 * shape, so dev and the e2e never call the real service. A query matches a place when every
 * word of it is in the place's name; "unavailable" answers 503, as Nominatim down would.
 */
export const MOCK_PLACES = [
	{
		display_name: 'Teatro Sucre, Manabí, Quito, Pichincha, Ecuador',
		lat: '-0.2128949',
		lon: '-78.5094284'
	},
	{
		display_name: 'Casa de la Música, Valladolid, Quito, Pichincha, Ecuador',
		lat: '-0.2037',
		lon: '-78.4919'
	},
	{
		display_name: 'Teatro Carlos Cueva Tamariz, Calle Larga, Cuenca, Azuay, Ecuador',
		lat: '-2.8972345',
		lon: '-79.0045'
	},
	{
		display_name: 'Teatro Centro de Arte, Guayaquil, Guayas, Ecuador',
		lat: '-2.1733',
		lon: '-79.9087'
	}
];

export function mockSearch(
	query: string
): { status: 200; body: typeof MOCK_PLACES } | { status: 503; body: string } {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.includes('unavailable')) return { status: 503, body: 'unavailable' };
	const found = MOCK_PLACES.filter((p) =>
		words.every((w) => p.display_name.toLowerCase().includes(w))
	);
	return { status: 200, body: found.slice(0, 5) };
}
