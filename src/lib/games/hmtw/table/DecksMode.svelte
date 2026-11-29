<!--
	Decks mode: the two decks, their discards, and the seats around them.

	This is most of a Crawl session. A Test of Fate is a card off the top of the
	player deck, and that is the whole interaction — so the mode that does only
	that is worth shipping on its own, before any of the Challenge machinery
	exists.

	The discard is a *source* as well as a destination, which is the one thing
	here that is not obvious: ch.5's High Chant picks inspiration cards out of
	the minor arcana discard pile and hands them round, so you have to be able to
	reach into it and take a named card. That is also the only place a command
	may name a card, because it is the only pile whose faces everyone can see.
-->
<script lang="ts">
	import Pile from './Pile.svelte';
	import SeatRail from './SeatRail.svelte';
	import PileViewer from './PileViewer.svelte';
	import FatePile from './FatePile.svelte';
	import { mayReach } from '../engine/zones';
	import type { FaceIndex } from './faces';
	import type { ProjectedTable } from '$lib/card-table/client-types';
	import { createSelection, type Pick } from '$lib/card-table/selection';

	let {
		table,
		seats,
		faces,
		mySeatId,
		canAct = false,
		busy = false,
		onCommand
	}: {
		table: ProjectedTable;
		seats: { id: string; name: string; status: string; isGm: boolean }[];
		faces: FaceIndex;
		mySeatId: string | null;
		/** Whether this viewer holds an admitted seat. Watchers may look, not touch. */
		canAct?: boolean;
		busy?: boolean;
		onCommand: (command: unknown) => void;
	} = $props();

	let selectedPick = $state<Pick | null>(null);
	const selection = createSelection(() => (selectedPick = selection.selected));

	let openPile = $state<string | null>(null);
	let zoomed = $state<string | null>(null);

	const isGm = $derived(canAct && table.gmSeat === mySeatId);
	/** Nothing is offered to somebody who cannot use it. A control that refuses
	 * when pressed is worse than one that is plainly not for you. */
	const locked = $derived(busy || !canAct);
	const zone = (id: string) => table.zones[id];

	/** Whether this seat runs the table: the GM, or anyone while nobody holds the GM seat. */
	const runs = $derived(canAct && (!table.gmSeat || table.gmSeat === mySeatId));

	function select(pick: Pick) {
		if (!canAct || !mySeatId || !mayReach(pick.zone, mySeatId, runs, 'take')) return;
		selection.select(pick);
	}

	function drop(zoneId: string) {
		if (!canAct || !mySeatId || !mayReach(zoneId, mySeatId, runs, 'put')) return;
		const move = selection.place(zoneId);
		if (move) onCommand({ type: 'move', from: move.from, to: move.to });
	}

	/** The Fool has come out, so both decks want shuffling at the end of the round. */
	const foolIsOut = $derived(table.round.foolDrawn);

	/**
	 * Focus follows the pane, and comes back when it goes.
	 *
	 * The pane is appended after everything else in the DOM, so leaving focus on
	 * the pile that opened it meant a keyboard user had to tab through the whole
	 * rest of the table to reach the cards they had just asked to look at. It is
	 * not a modal — the table behind it stays usable, which is deliberate, so
	 * this moves focus rather than trapping it.
	 */
	let openedFrom: HTMLElement | null = null;

	function openPileFrom(id: string, event?: Event) {
		openedFrom = (event?.currentTarget as HTMLElement) ?? (document.activeElement as HTMLElement);
		openPile = id;
	}

	function closePane() {
		openPile = null;
		openedFrom?.focus();
		openedFrom = null;
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		// One key, in the order you would expect to back out: close the zoom,
		// then the pane, then put down whatever you are holding.
		if (zoomed) zoomed = null;
		else if (openPile) closePane();
		else selection.clear();
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="decks">
	<SeatRail
		{table}
		{seats}
		{faces}
		{mySeatId}
		{isGm}
		selected={selectedPick}
		onSelect={select}
		onDrop={drop}
		mayPut={() => runs}
	/>

	<div class="decks__table">
		{#if foolIsOut}
			<p class="prompt">
				The Fool is out. Both decks are shuffled at the end of the round.
				{#if isGm}
					<button
						type="button"
						class="ct-btn"
						onclick={() => onCommand({ type: 'reshuffle', deck: 'player' })}
					>
						Shuffle the player deck
					</button>
					<button
						type="button"
						class="ct-btn"
						onclick={() => onCommand({ type: 'reshuffle', deck: 'gm' })}
					>
						Shuffle the GM deck
					</button>
				{/if}
			</p>
		{/if}

		{#if zone('fate').count > 0}
			<div class="decks__fate">
				<FatePile
					zone={zone('fate')}
					{faces}
					selected={selectedPick}
					{locked}
					onSelect={select}
					onClear={() => onCommand({ type: 'clear-fate' })}
				/>
			</div>
		{/if}

		<h2 class="ct-zone-label decks__heading">Decks</h2>
		<div class="decks__piles">
			<!-- Named for whose pile it is, matching the deck above it and the same
			     four piles in a Challenge. They read "Minor arcana discard" and
			     "Major arcana discard" here while the deck beside them said "Player
			     deck" — the same pair labelled by what is in it in one mode and by
			     whose it is in the other, which is a thing to work out rather than
			     read. What the pile holds is on the card facing up. -->
			{#each [['player', 'Player deck', 'Player discard'], ['gm', 'GM deck', 'GM discard']] as [deck, deckLabel, discardLabel] (deck)}
				<div class="decks__pair">
					<Pile
						zone={zone(`deck:${deck}`)}
						label={deckLabel}
						{faces}
						compact
						selected={selectedPick}
						droppable={selectedPick !== null}
						onSelect={select}
						onDrop={drop}
					/>
					<Pile
						zone={zone(`discard:${deck}`)}
						label={discardLabel}
						{faces}
						compact
						selected={selectedPick}
						droppable={selectedPick !== null}
						onSelect={select}
						onDrop={drop}
						onOpen={(id) => openPileFrom(id)}
					/>
					<button
						type="button"
						class="ct-btn decks__flip"
						disabled={locked || zone(`deck:${deck}`).count === 0}
						onclick={() =>
							onCommand({
								type: 'move',
								from: { zone: `deck:${deck}` },
								// Onto the table, not into the discard. A card that vanished
								// the instant it landed meant nobody could see what a test of
								// fate came to, and pushing fate adds a second card to the
								// first.
								to: 'fate'
							})}
					>
						Turn one over
					</button>
					{#if isGm}
						<button
							type="button"
							class="ct-btn ct-btn--quiet decks__shuffle"
							onclick={() => onCommand({ type: 'reshuffle', deck })}
						>
							Shuffle the discard back in
						</button>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>

{#if openPile}
	<PileViewer
		pile={zone(openPile)}
		{faces}
		selected={selectedPick}
		hint={runs
			? "Pick one up, then click a seat's Inspiration slot to give it to them."
			: 'Pick one up to move it, or look closer.'}
		bind:zoomed
		onSelect={select}
		onClose={closePane}
	/>
{/if}

<style>
	.decks {
		display: grid;
		gap: 1.5rem;
		padding: 1.25rem;
	}
	.decks__table {
		display: grid;
		gap: 1rem;
		align-content: start;
		min-inline-size: 0;
	}
	.decks__heading {
		margin: 0;
		font-size: var(--ct-step-body);
		color: var(--ct-mark);
	}
	.decks__piles {
		display: grid;
		gap: 1rem;
	}
	/* A deck beside its discard, and under each the one thing you do to it. */
	.decks__pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem 0.5rem;
		align-items: start;
	}
	.decks__shuffle {
		grid-column: 2;
	}

	.prompt {
		border: 1px solid var(--ct-rule-strong);
		border-radius: 4px;
		padding: 0.6rem 0.8rem;
		margin: 0;
		color: var(--ct-mark);
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	/*
	 * Wide: the same two parts as a Challenge, in the same places. The seats
	 * are the table; the decks are the panel beside it, pinned under the bar.
	 */
	@media (min-width: 62rem) {
		.decks {
			grid-template-columns: minmax(0, 1fr) 19.5rem;
			gap: 0;
			padding: 0;
			align-items: start;
			min-block-size: calc(100dvh - var(--ct-top-h, 0px));
		}
		.decks > :global(.rail) {
			align-self: stretch;
			padding: 1rem 1.25rem 1.5rem;
			border-inline-end: 1px solid var(--ct-rule-strong);
		}
		.decks__table {
			position: sticky;
			inset-block-start: var(--ct-top-h, 0px);
			max-block-size: calc(100dvh - var(--ct-top-h, 0px));
			overflow-y: auto;
			overscroll-behavior: contain;
			padding: 1rem 1.25rem 1.5rem 1rem;
		}
	}
</style>
