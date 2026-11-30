import axe from 'axe-core';
import { expect } from 'vitest';

/** Runs axe on a rendered element and fails with the rule ids that were violated. */
export async function expectNoAxeViolations(element: Element): Promise<void> {
	const results = await axe.run(element, {
		// Colour contrast needs real fonts and layout; tokens.css is held to AA by contrast.spec.ts.
		rules: { region: { enabled: false } }
	});
	const found = results.violations.map(
		(v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`
	);
	expect(found).toEqual([]);
}
