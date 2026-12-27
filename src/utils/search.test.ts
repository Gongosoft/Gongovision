import { describe, expect, it } from 'vite-plus/test';
import { fuzzyScore, matchesText, normalizeQuery } from '@/utils/search.ts';

describe('matchesText', () => {
	it('makes punctuation, case and diacritics optional', () => {
		expect(matchesText('xplay', 'X-Play')).toBe(true);
		expect(matchesText('pokemon', 'Pokémon')).toBe(true);
		expect(matchesText('chef', null, 'Great Chefs')).toBe(true);
	});

	it('matches nothing when the query has no letters or numbers', () => {
		expect(matchesText('?!', 'Anything')).toBe(false);
	});
});

describe('fuzzyScore', () => {
	it.each([
		['great xhef', 'Great Chefs of Hawaii'],
		['iron chief', 'Iron Chef'],
		['compter', 'The Computer Chronicles']
	])('finds %s in %s', (query, title) => {
		expect(fuzzyScore(query, title)).toBeGreaterThan(0);
	});

	it('needs every word to match', () => {
		expect(fuzzyScore('iron potato', 'Iron Chef')).toBe(0);
	});
});

describe('normalizeQuery', () => {
	it('folds case and spacing but keeps punctuation', () => {
		expect(normalizeQuery('  X-Play   2 ')).toBe('x-play 2');
	});
});
