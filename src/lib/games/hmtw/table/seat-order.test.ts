import { describe, expect, it } from 'vitest';
import { partyOrder } from './seat-order';

const party = [{ id: 'ash' }, { id: 'bel' }, { id: 'cai' }, { id: 'dru' }];
const zones = [{ id: 'arena' }, { id: 'pillar' }];
const ids = (seats: { id: string }[]) => seats.map((s) => s.id);

describe('partyOrder', () => {
	it('puts you first, then your zone, then the rest by zone', () => {
		const at = { ash: 'arena', bel: 'pillar', cai: 'pillar', dru: 'arena' };
		expect(ids(partyOrder(party, 'cai', at, zones))).toEqual(['cai', 'bel', 'ash', 'dru']);
	});

	it('keeps seat order when nobody is placed, with you first', () => {
		expect(ids(partyOrder(party, 'bel', {}, zones))).toEqual(['bel', 'ash', 'cai', 'dru']);
		expect(ids(partyOrder(party, 'bel', {}, []))).toEqual(['bel', 'ash', 'cai', 'dru']);
	});

	it('puts anyone not placed last, and treats a removed zone as not placed', () => {
		const at = { ash: null, bel: 'pillar', cai: 'gone', dru: 'arena' };
		expect(ids(partyOrder(party, 'dru', at, zones))).toEqual(['dru', 'bel', 'ash', 'cai']);
	});

	it('does not gather the unplaced round an unplaced you', () => {
		const at = { ash: 'pillar', dru: 'arena' };
		expect(ids(partyOrder(party, 'bel', at, zones))).toEqual(['bel', 'dru', 'ash', 'cai']);
	});

	it('orders by zone alone for a viewer who is not one of them', () => {
		const at = { ash: 'pillar', bel: 'arena', cai: 'pillar', dru: 'arena' };
		expect(ids(partyOrder(party, null, at, zones))).toEqual(['bel', 'dru', 'ash', 'cai']);
		expect(ids(partyOrder(party, 'the-gm', at, zones))).toEqual(['bel', 'dru', 'ash', 'cai']);
	});
});
