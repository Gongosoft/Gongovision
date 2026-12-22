import { fileURLToPath, URL } from 'url';
import { defineConfig } from 'vite-plus';

// unit tests run in Node, without the Cloudflare, PWA and Vue plugins from vite.config.ts
export default defineConfig({
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('src', import.meta.url))
		}
	},
	test: {
		environment: 'node',
		include: ['src/**/*.test.ts'],
		setupFiles: ['src/lib/schedule/test-setup.ts']
	}
});
