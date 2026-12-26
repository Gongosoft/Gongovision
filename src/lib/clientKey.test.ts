import { clientKey } from '@/lib/clientKey.ts';
import { describe, expect, it } from 'vite-plus/test';

describe('clientKey', () => {
	it('keeps IPv4 addresses whole', () => {
		expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
	});

	it('groups IPv6 addresses by /64', () => {
		expect(clientKey('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
		expect(clientKey('2001:0DB8:1:2::9')).toBe('2001:db8:1:2');
		expect(clientKey('2001:db8:1:3::9')).not.toBe(clientKey('2001:db8:1:2::9'));
	});

	it('expands a shortened prefix', () => {
		expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0');
		expect(clientKey('::1')).toBe('0:0:0:0');
	});

	it('puts requests without an address in one bucket', () => {
		expect(clientKey(null)).toBe('unknown');
	});
});
