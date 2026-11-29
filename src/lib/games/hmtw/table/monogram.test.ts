import { describe, expect, it } from 'vitest';
import { monogram } from './monogram';

describe('monogram', () => {
	it('takes the first two letters of a single name', () => {
		expect(monogram('Ash')).toBe('As');
		expect(monogram('grimwold')).toBe('Gr');
	});

	it('takes the initials of the first two words', () => {
		expect(monogram('Red Cloak')).toBe('RC');
		expect(monogram('king of swords')).toBe('KO');
	});

	it('skips punctuation and stray spaces', () => {
		expect(monogram("  'Ol Bel ")).toBe('OB');
		expect(monogram('X')).toBe('X');
		expect(monogram('Zombie 4')).toBe('Z4');
	});

	it('has an answer for a name with no letters in it', () => {
		expect(monogram('')).toBe('?');
		expect(monogram('—')).toBe('?');
	});
});
