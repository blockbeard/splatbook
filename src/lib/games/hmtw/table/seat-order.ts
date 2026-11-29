/**
 * The order the adventurers sit in, for whoever is looking.
 *
 * Seat order is the order people asked for a seat, which is the same on every
 * screen and so puts you somewhere different on each. Here you are always
 * first, so your own seat is in the same place every round; then whoever
 * stands in your zone, since those are the people you can reach; then
 * everybody else, zone by zone in the GM's order, with anyone not placed last.
 * Within a group, seat order holds, so nobody moves unless somebody changes
 * zone.
 *
 * A viewer with no seat among them (the GM, somebody watching) gets the same
 * list without the first two steps: by zone, in the GM's order.
 */
export function partyOrder<T extends { id: string }>(
	party: readonly T[],
	me: string | null,
	at: Readonly<Record<string, string | null | undefined>>,
	zones: readonly { id: string }[]
): T[] {
	const index = new Map(zones.map((zone, i) => [zone.id, i]));
	const placed = (id: string) => {
		const zone = at[id];
		return zone && index.has(zone) ? zone : null;
	};
	const mine = me !== null && party.some((p) => p.id === me) ? placed(me) : null;
	const rank = (id: string) => {
		if (id === me) return 0;
		const zone = placed(id);
		if (zone !== null && zone === mine) return 1;
		return 2 + (zone === null ? zones.length : index.get(zone)!);
	};
	return party
		.map((seat, i) => ({ seat, i, rank: rank(seat.id) }))
		.sort((a, b) => a.rank - b.rank || a.i - b.i)
		.map(({ seat }) => seat);
}
