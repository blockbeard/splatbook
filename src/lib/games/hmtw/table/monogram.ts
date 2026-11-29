/**
 * Two letters to know somebody by at a glance: the mark on their seat, repeated
 * wherever they are named (who is in which zone, who played what).
 *
 * Made from the name the table already holds, so nobody uploads anything and
 * nothing is fetched. One word gives its first two letters ("Ash" is "As");
 * more than one gives the first letter of the first two ("Red Cloak" is "RC").
 * Two names that start alike get the same mark, which is why the name is
 * always printed beside it: the mark is for finding, not for telling apart.
 */
export function monogram(name: string): string {
	const words = name
		.split(/\s+/)
		.map((word) => Array.from(word).filter((ch) => /[\p{L}\p{N}]/u.test(ch)))
		.filter((letters) => letters.length > 0);
	if (words.length === 0) return '?';
	const [first, second] = words;
	const pair = second ? [first[0], second[0]] : [first[0], first[1] ?? ''];
	return pair[0].toUpperCase() + (second ? pair[1].toUpperCase() : pair[1].toLowerCase());
}
