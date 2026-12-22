// What an admin did (C24's `action`), in words: the event's history and the audit log share it.
import { m } from '#lib/paraglide/messages.js';

const ACTIONS: Record<string, () => string> = {
	'event.unpublished': m.admin_action_event_unpublished
};

/** The action's label; one this page does not know yet shows as the log has it. */
export const actionLabel = (action: string) => ACTIONS[action]?.() ?? action;
