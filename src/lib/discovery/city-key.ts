/**
 * The key a city is listed by (C12, C13): accents removed, lower case, spaces collapsed and
 * trimmed, so "Bogotá", "bogota" and " BOGOTA " are one city. catalog stores the same key on
 * every event (`venue.cityKey`, slice a decision 2); this copy is what the BFF and the mock use
 * to read a `?city=`. Keep both in step: ticketmesh's catalog tests the same cases.
 */
export const cityKey = (city: string): string =>
	city.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
