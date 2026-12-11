/**
 * The mock's identity (ticketmesh auth, B11): accounts, businesses and refresh tokens.
 * - Access tokens are unsigned JWTs (`mockJwt`) that last `accessTtlSeconds` (900, as auth).
 * - A refresh token is spent on use and answered with the next one, in the same family. Spent
 *   again within `graceMs` (two tabs, two requests at once), it answers again. Later, it still
 *   answers the same successor while that one has never been used (the answer was lost on the
 *   way, ADR 0011); once the successor is used, the family is revoked and every token in it
 *   refused, as a stolen token would be.
 * - An admin creates a business and its first member, who logs in with `business` and a
 *   `business_id` claim (C8).
 */
import {
	ADMIN_ID,
	BUYER_ID,
	DEBUT_BUSINESS_ID,
	DEBUT_MEMBER_ID,
	ORGANIZER_ID,
	QUIET_BUSINESS_ID,
	QUIET_MEMBER_ID,
	WORKSHOP_BUSINESS_ID,
	WORKSHOP_MEMBER_ID,
	mockJwt,
	sample
} from './fixtures.js';

export interface MockUser {
	id: string;
	password: string;
	roles: string[];
	businessId?: string;
}

interface RefreshToken {
	userEmail: string;
	family: string;
	expiresAt: number;
	/** When it was spent, and the pair it was answered with. */
	spentAt?: number;
	answer?: TokenPair;
}

export interface TokenPair {
	access_token: string;
	token_type: 'Bearer';
	expires_in: number;
	refresh_token: string;
	refresh_expires_in: number;
}

export const REFRESH_TTL_SECONDS = 30 * 24 * 3600;

const users = new Map<string, MockUser>();
const refreshTokens = new Map<string, RefreshToken>();
const revokedFamilies = new Set<string>();
const businesses = new Map<string, { id: string; name: string }>();
let accessTtlSeconds = 900;
let graceMs = 5000;

export const admin = { email: 'admin@sample.test', password: 'sample-password-1' };
/** The member of a second business that has no events yet. */
export const quietMember = { email: 'quiet@sample.test', password: 'sample-password-1' };
/** The member of a third business, where the wizard's e2e makes its drafts. */
export const workshopMember = { email: 'workshop@sample.test', password: 'sample-password-1' };
/** The member of a fourth business with no events: the 3-minute walkthrough's first-timer. */
export const debutMember = { email: 'debut@sample.test', password: 'sample-password-1' };

/**
 * Seeded accounts: a buyer, an admin, the organizer, who is the member of the sample business
 * (as ticketmesh's dev seed is since B11), the member of a second business with no events, and
 * the member of a third, where the wizard's e2e makes its drafts, and of a fourth, where the
 * 3-minute walkthrough publishes its first event.
 */
export function resetAccounts(options: { accessTtlSeconds?: number; graceMs?: number } = {}) {
	users.clear();
	refreshTokens.clear();
	revokedFamilies.clear();
	businesses.clear();
	accessTtlSeconds = options.accessTtlSeconds ?? 900;
	graceMs = options.graceMs ?? 5000;
	users.set(sample.credentials.email, {
		id: BUYER_ID,
		password: sample.credentials.password,
		roles: ['buyer']
	});
	users.set(sample.organizer.email, {
		id: ORGANIZER_ID,
		password: sample.organizer.password,
		roles: ['business'],
		businessId: sample.business.id
	});
	businesses.set(sample.business.id, { id: sample.business.id, name: sample.business.name });
	users.set(quietMember.email, {
		id: QUIET_MEMBER_ID,
		password: quietMember.password,
		roles: ['business'],
		businessId: QUIET_BUSINESS_ID
	});
	businesses.set(QUIET_BUSINESS_ID, { id: QUIET_BUSINESS_ID, name: 'Quiet stage (sample data)' });
	users.set(workshopMember.email, {
		id: WORKSHOP_MEMBER_ID,
		password: workshopMember.password,
		roles: ['business'],
		businessId: WORKSHOP_BUSINESS_ID
	});
	businesses.set(WORKSHOP_BUSINESS_ID, {
		id: WORKSHOP_BUSINESS_ID,
		name: 'Draft workshop (sample data)'
	});
	users.set(debutMember.email, {
		id: DEBUT_MEMBER_ID,
		password: debutMember.password,
		roles: ['business'],
		businessId: DEBUT_BUSINESS_ID
	});
	businesses.set(DEBUT_BUSINESS_ID, { id: DEBUT_BUSINESS_ID, name: 'First night (sample data)' });
	users.set(admin.email, { id: ADMIN_ID, password: admin.password, roles: ['admin'] });
}
resetAccounts();

export const findUser = (email: string) => users.get(email);

export function addUser(email: string, user: MockUser): boolean {
	if (users.has(email)) return false;
	users.set(email, user);
	return true;
}

/** A fresh pair for a user; `family` continues a rotation. */
export function issueTokens(email: string, family: string = crypto.randomUUID(), now = Date.now()) {
	const user = users.get(email);
	if (!user) throw new Error(`no mock user ${email}`);
	const refresh = crypto.randomUUID();
	refreshTokens.set(refresh, {
		userEmail: email,
		family,
		expiresAt: now + REFRESH_TTL_SECONDS * 1000
	});
	const extra = user.businessId ? { business_id: user.businessId } : {};
	return {
		access_token: mockJwt(user.id, user.roles, accessTtlSeconds, now, extra),
		token_type: 'Bearer',
		expires_in: accessTtlSeconds,
		refresh_token: refresh,
		refresh_expires_in: REFRESH_TTL_SECONDS
	} satisfies TokenPair;
}

/**
 * Why the mock refused a refresh token, in the server's log: a lapse test that loses its session
 * then says which rule ended it (a rare CI failure, 2026-12-10). Mock tokens only, never real ones.
 */
function refused(reason: string, entry?: RefreshToken, now = Date.now()): null {
	const family = entry ? `, family ${entry.family.slice(0, 8)}` : '';
	const spent = entry?.spentAt === undefined ? '' : `, spent ${now - entry.spentAt} ms ago`;
	console.warn(`mock auth: refresh refused (${reason}${family}${spent})`);
	return null;
}

/** Spends a refresh token: the next pair, or null (unknown, expired, revoked, reused late). */
export function refresh(token: string, now = Date.now()): TokenPair | null {
	const entry = refreshTokens.get(token);
	if (!entry) return refused('unknown token');
	if (revokedFamilies.has(entry.family)) return refused('family revoked', entry, now);
	if (entry.expiresAt <= now) return refused('expired', entry, now);
	if (entry.spentAt !== undefined) {
		if (now - entry.spentAt <= graceMs && entry.answer) return entry.answer;
		const next = entry.answer && refreshTokens.get(entry.answer.refresh_token);
		if (entry.answer && next && next.spentAt === undefined) {
			// A lost answer (ADR 0011): the same successor, with an access token minted now.
			const user = users.get(entry.userEmail)!;
			const extra = user.businessId ? { business_id: user.businessId } : {};
			return {
				...entry.answer,
				access_token: mockJwt(user.id, user.roles, accessTtlSeconds, now, extra)
			};
		}
		revokedFamilies.add(entry.family);
		return refused('reused after its successor was used, family revoked', entry, now);
	}
	entry.spentAt = now;
	entry.answer = issueTokens(entry.userEmail, entry.family, now);
	return entry.answer;
}

/** C8. Null when the member's email has an account. */
export function createBusiness(name: string, member: { email: string; password: string }) {
	if (users.has(member.email)) return null;
	const business = { id: crypto.randomUUID(), name };
	const memberId = crypto.randomUUID();
	businesses.set(business.id, business);
	users.set(member.email, {
		id: memberId,
		password: member.password,
		roles: ['business'],
		businessId: business.id
	});
	return { ...business, member: { id: memberId, email: member.email } };
}
