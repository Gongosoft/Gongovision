import type { OxlintConfig } from 'vite-plus/lint';

// https://oxc.rs/docs/guide/usage/linter/config-file-reference.html
export default {
	categories: {
		correctness: 'warn',
		perf: 'warn',
		restriction: 'warn',
		style: 'warn',
		suspicious: 'warn'
	},
	env: {
		browser: true,
		vue: true
	},
	ignorePatterns: ['**/*.js', '**/*.jsx', '**/*.mjs', '/public/'],
	jsPlugins: [
		{ name: 'perfectionist', specifier: 'eslint-plugin-perfectionist' },
		{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }
	],
	options: {
		maxWarnings: 42,
		typeAware: true,
		typeCheck: true
	},
	overrides: [
		{
			files: ['*.config.ts', 'src/scripts/*.ts'],
			rules: {
				'import/no-nodejs-modules': 'off',
				'unicorn/import-style': 'off'
			}
		},
		{
			files: ['src/main.ts'],
			rules: {
				'eslint/new-cap': 'off'
			}
		},
		{
			files: [
				'src/components/DiscordWebhook.vue',
				'src/components/Emails.vue',
				'src/components/GongoizerControls.vue',
				'src/components/WebPush.vue'
			],
			rules: {
				'eslint/no-alert': 'off'
			}
		},
		{
			files: ['src/components/videojs/**/*.ts'],
			rules: {
				'import/no-relative-parent-imports': 'off'
			}
		},
		{
			files: ['src/lib/emotewall/config.ts'],
			rules: {
				'promise/prefer-await-to-then': 'off'
			}
		},
		{
			files: ['src/lib/gongoizer/palettes.ts', 'src/lib/gongoizer/presets.ts'],
			rules: {
				'unicorn/no-zero-fractions': 'off'
			}
		},
		{
			files: ['src/router/router.ts'],
			rules: {
				'typescript/explicit-function-return-type': 'off'
			}
		},
		{
			files: ['src/scripts/syncEmotes.ts'],
			rules: {
				'no-await-in-loop': 'off'
			}
		},
		{
			files: ['src/scripts/userscripts/twitch.user.ts'],
			rules: {
				'unicorn/prefer-modern-dom-apis': 'off'
			}
		},
		{
			files: ['src/server/notifications.ts', 'src/server/worker.ts'],
			rules: {
				'eslint/complexity': 'off'
			}
		},
		{
			files: ['src/sw.ts'],
			rules: {
				'eslint/no-underscore-dangle': ['warn', { allow: ['__WB_MANIFEST'] }],
				'no-await-in-loop': 'off'
			}
		}
	],
	plugins: ['eslint', 'oxc', 'import', 'jsdoc', 'promise', 'typescript', 'unicorn', 'vue'],
	rules: {
		'eslint/capitalized-comments': 'off',
		'eslint/func-style': 'off',
		'eslint/id-length': 'off',
		'eslint/max-params': 'off',
		'eslint/max-statements': 'off',
		'eslint/new-cap': ['warn', { capIsNewExceptions: ['Gongify', 'GM_xmlhttpRequest'] }],
		'eslint/no-console': 'off',
		'eslint/no-continue': 'off',
		'eslint/no-duplicate-imports': ['warn', { allowSeparateTypeImports: true }],
		'eslint/no-magic-numbers': 'off',
		'eslint/no-plusplus': 'off',
		'eslint/no-ternary': 'off',
		'eslint/no-undefined': 'off',
		'eslint/no-void': 'off',
		'eslint/one-var': 'off',
		'eslint/sort-imports': ['warn', { ignoreCase: true, ignoreDeclarationSort: true }],
		'eslint/sort-keys': 'off',
		'import/exports-last': 'off',
		'import/group-exports': 'off',
		'import/no-default-export': 'off',
		'import/no-named-export': 'off',
		'import/no-unassigned-import': 'off',
		'import/prefer-default-export': 'off',
		'import/unambiguous': 'off',
		'oxc/no-async-await': 'off',
		'oxc/no-optional-chaining': 'off',
		'oxc/no-rest-spread-properties': 'off',
		'perfectionist/sort-imports': [
			'error',
			{
				type: 'line-length',
				order: 'asc',
				fallbackSort: { type: 'alphabetical' },
				groups: ['side-effect-import', ['default-import', 'wildcard-import'], 'named-import', 'type-import'],
				newlinesBetween: 0
			}
		],
		'typescript/no-non-null-assertion': 'off',
		'typescript/no-unsafe-type-assertion': 'off',
		'unicorn/filename-case': 'off',
		'unicorn/no-null': 'off',
		'unicorn/number-literal-case': 'off',
		'unicorn/prefer-global-this': 'off',
		'unicorn/prefer-node-protocol': 'off',
		'vite-plus/prefer-vite-plus-imports': 'error',
		'vue/max-props': 'off'
	}
} satisfies OxlintConfig;
