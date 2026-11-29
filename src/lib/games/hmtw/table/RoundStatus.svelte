<!--
	The round, in the bar at the top of the table: which round and which
	initiative number, what the table is waiting for, and the one button that
	moves it on.

	This was three things in three places: a pinned guide line, a strip under it
	with the round and the count, and the GM's "End the round" beside that. They
	answer one question between them (where are we, and what happens next), so
	they are one line now, in the bar that stays on screen.

	The state leads, because "Round 3, Initiative 7" is how a player knows their
	turn has come. The guide is derived from the round's step, so it cannot drift
	from the round it describes.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import { suggest, type GuideWords } from './guide';
	import { HOLD_MS, actionKey, shouldHold } from './hold';
	import type { ProjectedTable } from '$lib/card-table/client-types';

	let {
		table,
		seats,
		words,
		waiting = [],
		isGm = false,
		runs = false,
		busy = false,
		hasHand = false,
		guideHeight = $bindable(0),
		onCommand,
		end
	}: {
		table: ProjectedTable;
		seats: { id: string; name: string; status: string; isGm: boolean }[];
		/** The pack's words for the end of a round. */
		words: { endOfRound: GuideWords['endOfRound'] };
		/** Seats waiting on the GM, so they can be let in without leaving the fight. */
		waiting?: { id: string; name: string }[];
		isGm?: boolean;
		/** The GM, or anyone while nobody holds the GM's seat. */
		runs?: boolean;
		busy?: boolean;
		/** Whether the viewer holds a hand, for the jump to it on a phone. */
		hasHand?: boolean;
		/** How tall the pinned guide is just now, so a jump can land clear of it. */
		guideHeight?: number;
		onCommand: (command: unknown) => void;
		/**
		 * The rest of the bar's first line: the page's own controls for the
		 * whole table. Drawn here, ahead of the guide, so the guide can be the
		 * bar's last line in the document as it is on the screen.
		 */
		end?: Snippet;
	} = $props();

	/** What the table would do next, said to whoever is looking. */
	const guide = $derived(suggest(table, seats, words));

	// A moment's grace when the guide's button changes what it does, so a press
	// aimed at the old one can't land on the new (`hold.ts`, phase 33).
	let held = $state(false);
	let heldTimer: ReturnType<typeof setTimeout> | undefined;
	let lastAction: string | null = null;
	$effect(() => {
		const key = actionKey(table.round.step, table.round.count, guide.action?.label);
		if (shouldHold(lastAction, key)) {
			held = true;
			clearTimeout(heldTimer);
			heldTimer = setTimeout(() => (held = false), HOLD_MS);
		}
		lastAction = key;
	});
	$effect(() => () => clearTimeout(heldTimer));

	const step = $derived(table.round.step);
</script>

<p class="status__state">
	<span class="status__round"
		>Round {table.round.number || '—'}{step === 'deal' && table.round.number > 0
			? ' over'
			: ''}</span
	>
	<span class="status__count">
		Initiative
		<strong>{table.round.count ?? '—'}</strong>
	</span>
</p>

{#if isGm && step !== 'deal' && step !== 'over'}
	<!-- The round ended early, which costs everyone still to act their turn, so
	     it is quiet and it asks. Once the round is over the guide's own button
	     ends it, and this one steps aside rather than say the same thing twice. -->
	<button
		type="button"
		class="ct-btn ct-btn--quiet status__end"
		onclick={() => {
			if (confirm('End the round now? Everyone still to act loses their turn.'))
				onCommand({ type: 'end-round' });
		}}>End the round</button
	>
{/if}

{@render end?.()}

{#if guide || (isGm && waiting.length > 0)}
	<div class="guide" bind:offsetHeight={guideHeight}>
		{#if isGm}
			<!-- A seat request in the line that stays on screen (Card Table Test 3,
			     note 1): on a window a third of an ultrawide, the list further
			     down was below the bottom of the screen, and nobody saw it. -->
			{#each waiting as seat (seat.id)}
				<span class="guide__ask">
					<span>{seat.name} is asking for a seat</span>
					<form method="POST" action="?/admit">
						<input type="hidden" name="seatId" value={seat.id} />
						<button type="submit" class="ct-btn ct-btn--primary">Let in</button>
					</form>
					<form method="POST" action="?/decline">
						<input type="hidden" name="seatId" value={seat.id} />
						<button type="submit" class="ct-btn ct-btn--quiet">Turn away</button>
					</form>
				</span>
			{/each}
		{/if}
		{#if guide}
			<span class="guide__text">{guide.text}</span>
		{/if}
		{#if guide?.action && (!guide.gmOnly || runs)}
			{@const action = guide.action}
			<!-- The filled button: the one thing the round is waiting for. "Next"
			     was a quiet button among the text, and the GM went looking for it in
			     the second live test. An override (skipping somebody, starting the
			     count early) is quiet, so it is never taken for Next (Session 14). -->
			<button
				type="button"
				class="ct-btn"
				class:ct-btn--primary={!guide.quiet}
				disabled={busy || held}
				onclick={() => onCommand(action.command)}
			>
				{action.label}
			</button>
		{/if}
		{#if hasHand}
			<a class="guide__jump" href="#your-hand">Your move</a>
		{/if}
		{#if guide?.rule}
			<!-- A new tab, so the table keeps its place mid-fight. -->
			<a
				class="guide__rule"
				href={resolve('/[game=game]/reference/[section]', {
					game: 'hmtw',
					section: guide.rule.page
				})}
				target="_blank"
				rel="noopener">{guide.rule.label}<span class="sr-only"> (opens in a new tab)</span></a
			>
		{/if}
	</div>
{/if}

<style>
	/* The state, at the top of the scale. */
	.status__state {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 0.9rem;
		flex-wrap: wrap;
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-size: var(--ct-step-loud);
		color: var(--ct-mark);
		line-height: 1.1;
	}
	.status__round {
		color: var(--ct-quiet);
		font-size: var(--ct-step-body);
	}
	.status__count {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		font-size: var(--ct-step-body);
		/* At 320px the word and the number together can be wider than the gutter
		   allows, and a flex item's default `min-width: auto` lets them push past
		   it rather than wrap. */
		flex-wrap: wrap;
		min-inline-size: 0;
	}
	.status__count strong {
		font-weight: 400;
		font-size: var(--ct-step-loud);
		/* The number is the answer; the word in front of it is the question. */
		min-inline-size: 1.1em;
		display: inline-block;
	}
	/*
	 * A voice at the table rather than an instruction from the software: it says
	 * what is happening and offers the obvious next thing.
	 */
	/*
	 * A line of its own, the bar's second. It shared the first with the title
	 * and the buttons, and a long line ("Bel, Cai and Zombie are all on 1…")
	 * wrapped to three and made the bar taller, which moved the whole fight
	 * down under the pointer every time the round stepped on.
	 */
	.guide {
		display: flex;
		gap: 0.5rem 0.75rem;
		align-items: center;
		flex-wrap: wrap;
		flex: 0 0 100%;
		min-inline-size: 0;
	}
	.status__end {
		margin-inline-start: auto;
	}
	/* The page's own controls come next and would take the far end themselves;
	   beside this button they sit against it. */
	.status__end + :global(.ct-top__end) {
		margin-inline-start: 0;
	}
	/* The hand and "Your move" are a long way down on a phone. The jump lands
	   on the hand, clear of this line. On a wide screen the hand is docked and
	   there is nowhere to jump to. */
	.guide__jump {
		display: none;
		color: var(--ct-mark);
		text-decoration: underline;
		min-block-size: 2.75rem;
		align-items: center;
	}
	.guide__ask {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
		color: var(--ct-mark);
	}
	.guide__ask form {
		margin: 0;
	}
	.guide__text {
		font-family: 'IM Fell English', Georgia, serif;
		font-size: 1.1rem;
		text-wrap: balance;
		min-inline-size: 0;
	}
	.guide__rule {
		color: var(--ct-mark);
		font-size: var(--ct-step-label);
	}
	/*
	 * Narrow: the guide is the last line of the bar, in a box of its own. The
	 * page pins the bar so that this line is what stays on screen (see the
	 * page's `.ct-top--guided`).
	 */
	@media (max-width: 61.99rem) {
		.guide {
			padding: 0.6rem 0.8rem;
			border: 1px solid var(--ct-rule-strong);
			border-radius: 4px;
		}
		.guide__ask {
			flex-basis: 100%;
		}
		.status__round,
		.status__count {
			font-size: var(--ct-step-loud);
		}
	}
	@media (max-width: 48rem) {
		.guide__jump {
			display: inline-flex;
		}
	}
</style>
