// Conventional Commits, scoped by module (SPEC.md, capability map) or by repo concern.
export default {
	extends: ['@commitlint/config-conventional'],
	rules: {
		'scope-enum': [
			2,
			'always',
			['design-system', 'platform', 'storefront', 'studio', 'i18n', 'deps', 'ci', 'repo']
		],
		'subject-case': [2, 'never', ['upper-case', 'pascal-case', 'start-case']],
		'header-max-length': [2, 'always', 72]
	}
};
