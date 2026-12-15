/**
 * The referral link `/r/{code}` (F5 slice b, C17): who the visitor is, what to remember, and
 * which requests are not a person opening the link. The route (`src/routes/r/[code]`) puts these
 * together; everything here is pure or takes its clock, so the server tests pin each case.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { ReferralVisit, ReferralVisitInput } from '#lib/api/schemas.js';
import type { Result } from '#lib/api/result.js';

/** The visitor's random id (decision 3): never an IP. httpOnly, a year. */
export const VISITOR_COOKIE = 'ts_vid';
export const VISITOR_MAX_AGE = 60 * 60 * 24 * 365;
/** The codes remembered per event (decision 2): `{eventId: code}`, 7 days, unsigned. */
export const REFERRAL_COOKIE = 'ts_ref';
export const REFERRAL_MAX_AGE = 60 * 60 * 24 * 7;
/** The most events the cookie remembers; the oldest is dropped. */
export const REFERRAL_MAX_EVENTS = 20;
/** How long `/r` waits for promotions before sending the visitor home (decision 5). */
export const VISIT_DEADLINE_MS = 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE = /^[A-Z0-9-]{4,20}$/;

/** The visitor id from the cookie, or a new one when it is missing or not ours. */
export function visitorId(cookie: string | undefined): { id: string; fresh: boolean } {
	return cookie && UUID.test(cookie)
		? { id: cookie, fresh: false }
		: { id: randomUUID(), fresh: true };
}

/** What promotions keeps for a visitor: SHA-256 of the id, in hex. */
export const visitorHash = (id: string) => createHash('sha256').update(id).digest('hex');

/**
 * One fixed visitor for link previews (decided by the owner on 2026-12-15): C17 answers where a
 * code leads only by recording a visit, so every preview shares this hash and adds at most one
 * visit per code and UTC day, the same margin accepted for crawlers not on the list.
 */
export const PREVIEW_HASH = visitorHash('preview');

// Link-preview fetchers and crawlers (decision 4); the list grows from what the logs show.
const PREVIEWERS =
	/facebookexternalhit|facebot|whatsapp|slackbot|slack-imgproxy|twitterbot|linkedinbot|telegrambot|discordbot|skypeuripreview|applebot|googlebot|bingbot|redditbot|pinterest|embedly|iframely|mastodon|bluesky|cardyb|vkshare|snapchat|viber|line\/|kakaotalk-scrap|google-pagerenderer|bot\b|crawler|spider/i;

/**
 * Whether a request is a person opening the link. A HEAD, a known link previewer and a browser's
 * prefetch or prerender still get the redirect (so a preview shows the event, F4) but count no
 * visit and set no cookie.
 */
export function isPersonOpening(method: string, headers: Headers): boolean {
	if (method !== 'GET') return false;
	if (PREVIEWERS.test(headers.get('user-agent') ?? '')) return false;
	const purpose = [headers.get('purpose'), headers.get('sec-purpose'), headers.get('x-purpose')]
		.join(' ')
		.toLowerCase();
	return !/prefetch|prerender|preview/.test(purpose);
}

/** `ts_ref` as ordered pairs, oldest first; anything not ours is dropped. */
export function readReferrals(cookie: string | undefined): [string, string][] {
	const pairs: [string, string][] = [];
	for (const pair of (cookie ?? '').split(',')) {
		const [eventId, code] = pair.split(':');
		if (eventId && code && UUID.test(eventId) && CODE.test(code)) pairs.push([eventId, code]);
	}
	return pairs.slice(-REFERRAL_MAX_EVENTS);
}

/** The cookie with this event's code, the last link winning, at most 20 events. */
export function rememberReferral(cookie: string | undefined, eventId: string, code: string) {
	const pairs = readReferrals(cookie).filter(([id]) => id !== eventId);
	pairs.push([eventId, code]);
	return pairs
		.slice(-REFERRAL_MAX_EVENTS)
		.map(([id, c]) => `${id}:${c}`)
		.join(',');
}

/**
 * `/r` opened at most `limit` times a window per client address (decision 6), in memory, so per
 * server instance. A full table forgets windows that have ended first, then the oldest.
 */
export function createLinkLimiter({
	limit = 30,
	windowMs = 60_000,
	maxKeys = 10_000,
	now = Date.now
}: { limit?: number; windowMs?: number; maxKeys?: number; now?: () => number } = {}) {
	const windows = new Map<string, { start: number; count: number }>();
	return (key: string): { allowed: true } | { allowed: false; retryAfter: number } => {
		const t = now();
		let w = windows.get(key);
		if (!w || t - w.start >= windowMs) {
			if (!w && windows.size >= maxKeys) {
				for (const [k, v] of windows) if (t - v.start >= windowMs) windows.delete(k);
				if (windows.size >= maxKeys) windows.delete(windows.keys().next().value!);
			}
			w = { start: t, count: 0 };
			windows.set(key, w);
		}
		if (w.count >= limit)
			return { allowed: false, retryAfter: Math.ceil((w.start + windowMs - t) / 1000) };
		w.count++;
		return { allowed: true };
	};
}

/** What `/r/{code}` answers (decision 5); the route turns it into a response. */
export type LinkOutcome =
	| {
			/** 302 to the event's own page. */
			kind: 'event';
			slug: string;
			/** Cookies to set, only for a person opening an active code's link. */
			visitorCookie?: string;
			referralCookie?: string;
	  }
	/** promotions down or slow: 302 home and a log line, never a 500. */
	| { kind: 'home' }
	/** The designed 404. */
	| { kind: 'not_found' }
	/** Over decision 6's limit: 429. */
	| { kind: 'limited'; retryAfter: number };

export interface LinkRequest {
	code: string;
	method: string;
	headers: Headers;
	/** The client's address, for the limit only: never sent on. */
	client: string;
	cookies: { visitor?: string; referrals?: string };
}

export interface LinkDeps {
	visit: (
		code: string,
		body: ReferralVisitInput,
		deadlineMs: number
	) => Promise<Result<ReferralVisit>>;
	limit: ReturnType<typeof createLinkLimiter>;
	log?: (message: string) => void;
}

/** A referral link opened: count the visit when a person opened it, and say where to go. */
export async function openLink(req: LinkRequest, deps: LinkDeps): Promise<LinkOutcome> {
	const gate = deps.limit(req.client);
	if (!gate.allowed) return { kind: 'limited', retryAfter: gate.retryAfter };
	// Codes are 4 to 20 of A-Z, 0-9 and "-", matched in upper case: anything else is unknown
	// without asking promotions.
	if (!/^[A-Za-z0-9-]{4,20}$/.test(req.code)) return { kind: 'not_found' };

	const person = isPersonOpening(req.method, req.headers);
	const visitor = person ? visitorId(req.cookies.visitor) : null;
	const visit = await deps.visit(
		req.code,
		{ visitorHash: visitor ? visitorHash(visitor.id) : PREVIEW_HASH },
		VISIT_DEADLINE_MS
	);
	if (!visit.ok) {
		if (visit.error.kind === 'not_found') return { kind: 'not_found' };
		(deps.log ?? console.warn)(
			`referral link ${req.code}: promotions answered ${visit.error.status} ${visit.error.code} (request ${visit.error.requestId}); sent home`
		);
		return { kind: 'home' };
	}
	const v = visit.value;
	if (!visitor || !v.active) return { kind: 'event', slug: v.eventSlug };
	return {
		kind: 'event',
		slug: v.eventSlug,
		visitorCookie: visitor.fresh ? visitor.id : undefined,
		referralCookie: rememberReferral(req.cookies.referrals, v.eventId, v.code)
	};
}
