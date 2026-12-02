import baseConfig from '@bergbok/prettier-config';
import type { OxfmtConfig } from 'vite-plus/fmt';

// https://oxc.rs/docs/guide/usage/formatter/config-file-reference.html
export default {
	...(baseConfig as OxfmtConfig),
	bracketSameLine: true,
	ignorePatterns: ['/public/scripts/main.js', '/wrangler.toml'],
	jsdoc: {
		bracketSpacing: false,
		capitalizeDescriptions: false,
		commentLineStrategy: 'keep',
		lineWrappingStyle: 'balance'
	},
	jsxSingleQuote: true,
	overrides: [{ ...baseConfig.overrides![0]!, files: ['*.yaml', '*.yml'] }] as OxfmtConfig['overrides'],
	printWidth: 120,
	quoteProps: 'consistent',
	sortPackageJson: {
		sortScripts: true
	}
} satisfies OxfmtConfig;
