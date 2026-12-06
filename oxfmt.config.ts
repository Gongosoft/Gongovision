import baseConfig from '@bergbok/oxfmt-config';
import type { OxfmtConfig } from 'vite-plus/fmt';

// https://oxc.rs/docs/guide/usage/formatter/config-file-reference.html
export default {
	...baseConfig,
	ignorePatterns: ['/public/scripts/main.js', '/wrangler.toml']
} satisfies OxfmtConfig;
