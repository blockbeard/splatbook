<!--
	What you can do now — the round, one step at a time (phase 32).

	The first live test (25 November 2026) had every card movable by everyone
	and nothing to say what a card was for: "being able to play your card
	anywhere is confusing", "in initiative phase you should click a card then
	click a button to confirm it as your initiative", "closing minor actions
	should reveal everyone's card and what they are doing". So this panel offers
	exactly the moves the step allows, for whoever you act for — your own seat,
	or every enemy group when you run the table — and nothing else:

	- Initiative: pick a card, then Play as initiative.
	- Your turn: choose the action, a card, who at; Play it, Ready it, Guard, or
	  skip.
	- Minor actions: put one down face down, ready one, or pass.
	- Any time a card is on the table: the Fool or an interrupt, out of turn;
	  use a readied card; show your initiative when you are attacked; take back
	  what nobody has answered yet.

	It never checks a value, a suit or a target. That is still the table's to
	judge.
-->
<script lang="ts">
	import Actions from './Actions.svelte';
	import AimPicker from './AimPicker.svelte';
	import type { Action, ActionCatalogue } from './actions';
	import type { FaceIndex } from './faces';
	import type { ProjectedTable } from '$lib/card-table/client-types';
	import type { Pick } from '$lib/card-table/selection';
	import type { Snippet } from 'svelte';
	import { creatureLabel } from '../engine/creatures';
	import {
		howButton,
		howsFor,
		aimFields,
		talentCommand,
		type How,
		type Moment,
		type TalentsByPath
	} from './talent';

	let {
		table,
		seats,
		faces,
		catalogue,
		talents = {},
		mySeatId,
		runs,
		busy,
		selected,
		chosen = $bindable(),
		custom = $bindable(),
		extras = $bindable(),
		collecting = $bindable(),
		onCommand,
		onDone,
		onPick,
		wide = false,
		hand: handArea
	}: {
		table: ProjectedTable;
		seats: readonly { id: string; name: string; status: string; isGm: boolean }[];
		faces: FaceIndex;
		catalogue: ActionCatalogue;
		/** Chapter 5's talents by path, from the pack (phase 33). */
		talents?: TalentsByPath;
		mySeatId: string;
		/** Whether you run the table, and so act for the enemy groups. */
		runs: boolean;
		busy: boolean;
		/** The card picked up from your hand, if any. */
		selected: Pick | null;
		chosen: Action | null;
		custom: string;
		/**
		 * Extra cards played with the first: a greater doom with its lesser, the
		 * Fool's partner. Collected by the parent, which owns the hand.
		 */
		extras: Pick[];
		/** Whether a pick from the hand adds to `extras` rather than choosing the card. */
		collecting: boolean;
		onCommand: (command: unknown) => void;
		/** Put down whatever is held, once a command has used it. */
		onDone: () => void;
		/** Pick a card up from your hand, as a click on it would. */
		onPick?: (pick: Pick) => void;
		/**
		 * Whether the hand is docked at the foot of a wide screen. There the
		 * button that sends the card sits beside the hand; on a narrow one it
		 * goes in a bar pinned to the bottom, since the hand scrolls away.
		 */
		wide?: boolean;
		/** The hand itself, drawn by the parent, which owns it. */
		hand: Snippet;
	} = $props();

	const step = $derived(table.round.step);
	const isGmSeat = $derived(table.gmSeat === mySeatId);
	const hand = $derived(`seat:${mySeatId}:hand`);

	/** Whoever you act for: your seat, unless it is the GM's; and the groups, if you run the table. */
	const mine = $derived([
		...(isGmSeat ? [] : [mySeatId]),
		...(runs ? table.opponents.filter((o) => o.count > 0).map((o) => o.id) : [])
	]);
	const nameOf = (id: string) =>
		seats.find((s) => s.id === id)?.name ??
		table.opponents.find((o) => o.id === id)?.name ??
		creatureLabel(table.opponents, id) ??
		'Somebody';
	const forWhom = (id: string) => (id === mySeatId ? 'you' : nameOf(id));

	/** The card in hand, picked up. */
	const card = $derived(selected?.zone === hand ? selected : null);
	/** What it is for: a menu choice, or the player's own words. */
	const label = $derived((custom.trim() || chosen?.name || '').slice(0, 60));

	/** Whom it is aimed at (phase 33): any number of people, or everyone in a zone. */
	let aimTargets = $state<string[]>([]);
	let aimZone = $state('');
	const aim = $derived({ targets: aimTargets, inZone: aimZone || undefined });
	/** Which of your holders is acting, when there is more than one. */
	let acting = $state('');

	function done() {
		extras = [];
		collecting = false;
		aimTargets = [];
		aimZone = '';
		chosen = null;
		custom = '';
		giveTo = '';
		giveAction = '';
		giveInterrupt = false;
		onDone();
	}

	function send(command: unknown) {
		onCommand(command);
		done();
	}

	/* ---- initiative ---- */
	const needInitiative = $derived(
		step === 'initiative' ? table.waitingOn.filter((h) => mine.includes(h)) : []
	);
	const hasInitiative = (h: string) =>
		(table.zones[h === mySeatId ? `seat:${h}:initiative` : `opponent:${h}:initiative`]?.count ??
			0) > 0;

	/* ---- the turn ---- */
	const upMine = $derived(step === 'turn' ? table.upNow.filter((h) => mine.includes(h)) : []);
	const minorMine = $derived(
		step === 'minor' ? table.waitingOn.filter((h) => mine.includes(h)) : []
	);
	const actingNow = $derived(
		upMine.includes(acting)
			? acting
			: minorMine.includes(acting)
				? acting
				: (upMine[0] ?? minorMine[0] ?? '')
	);

	/** How the chosen action's card goes down: face up, readied, or as your initiative. */
	const mode = $derived(
		chosen?.play === 'ready' ? 'ready' : chosen?.play === 'initiative' ? 'guard' : 'play'
	);

	const targets = $derived([
		...seats
			.filter((s) => s.status === 'admitted' && !s.isGm && s.id !== table.gmSeat)
			.map((s) => ({ id: s.id, name: s.name })),
		...table.opponents.flatMap((o) =>
			o.creatures
				.filter((c) => !c.down)
				.map((c) => ({ id: c.id, name: creatureLabel(table.opponents, c.id) ?? o.name }))
		)
	]);

	/* ---- taking back, showing, readied ---- */
	const takeBackable = $derived(
		mine.filter((h) => {
			if (step === 'initiative') return hasInitiative(h);
			// A minor action put down, or readied at this number, until the
			// minors turn over (Card Table Test 3, phase 33).
			const minorZone = h === mySeatId ? `seat:${h}:minor` : `opponent:${h}:minor`;
			if (
				step === 'minor' &&
				table.round.answered.includes(h) &&
				((table.zones[minorZone]?.count ?? 0) > 0 || (table.round.readiedNow ?? []).includes(h))
			)
				return true;
			const open = step === 'turn' || (step === 'minor' && table.round.answered.length === 0);
			return (
				open &&
				Object.values(table.plays).some(
					(p) => p.by === h && p.kind === 'turn' && p.number === table.round.count
				)
			);
		})
	);
	const myReadied = $derived(
		mine.filter(
			(h) =>
				(table.zones[h === mySeatId ? `seat:${h}:facedown` : `opponent:${h}:facedown`]?.count ??
					0) > 0
		)
	);
	// Only once the count is running: before it, nobody can be acting against
	// you, and the button only invited a mistake (second live test).
	const canShow = $derived(
		!isGmSeat &&
			(step === 'turn' || step === 'minor' || step === 'resolve') &&
			hasInitiative(mySeatId) &&
			!table.round.shown.includes(mySeatId)
	);
	const midRound = $derived(step === 'turn' || step === 'minor' || step === 'resolve');

	/** Whether the action picker is up for a turn or a minor action of yours. */
	const picking = $derived(
		needInitiative.length === 0 && (upMine.length > 0 || minorMine.length > 0)
	);

	/*
	 * The Fool, up front (phase 33). It worked in Session 14, under the closed
	 * "Out of turn", but the GM didn't remember it existed. A player's hand holds
	 * minors and the one major the player deck borrows, so a card with no suit in
	 * it is the Fool; the GM's hand is all majors and has none.
	 */
	const myFool = $derived(
		isGmSeat ? undefined : (table.zones[hand]?.cards ?? []).find((c) => faces[c] && !faces[c].suit)
	);
	const foolHeld = $derived(!!myFool && card?.card === myFool);
	/** Out of turn stays open once opened, through the turn, its minors and the resolve. */
	let outOpen = $state(false);

	const minorNow = $derived(minorMine.length > 0 && upMine.length === 0);

	/*
	 * A talent, or something else (phase 33): typed, with how it is played.
	 * The main picker's moment is your turn or your minor action; Out of turn's
	 * own picker has neither.
	 */
	const talent = $derived(!chosen && custom.trim().length > 0);
	const moment = $derived<Moment>(picking ? (minorNow ? 'minor' : 'turn') : 'other');
	/** Somebody to hand a card to (Counsel): another adventurer, and you one yourself. */
	const others = $derived(
		seats.filter(
			(s) => s.status === 'admitted' && !s.isGm && s.id !== table.gmSeat && s.id !== mySeatId
		)
	);
	const hows = $derived(howsFor(moment, !isGmSeat && others.length > 0));
	let giveTo = $state('');
	let giveAction = $state('');
	let giveInterrupt = $state(false);
	let how = $state<How>('now');
	/** The choice, kept valid for the moment: the usual one when it isn't. */
	const howNow = $derived(hows.includes(how) ? how : hows[0]);
	const giving = $derived(talent && howNow === 'give');
	const give = $derived({ to: giveTo, action: giveAction, interrupt: giveInterrupt });
	// Back to the usual one whenever the moment changes: "Out of turn" chosen
	// while waiting would otherwise still be chosen when your turn came.
	let lastMoment: Moment | null = null;
	$effect(() => {
		if (moment !== lastMoment || !hows.includes(how)) how = hows[0];
		lastMoment = moment;
	});
	/**
	 * The actions, open to read with no card picked and whether or not it is
	 * your turn (Chris, 28 November 2026: "show the move list without clicking a
	 * card so players can use it as a reference to think about their options").
	 * This viewer's alone, like the deal panel.
	 */
	let refOpen = $state(false);
	/** Out of turn is offered mid-round, and its picker shows only while it is. */
	const outShown = $derived(midRound && outOpen);
	/**
	 * Whether the menu of actions is up: a card of yours is picked on your turn
	 * or minor action, or you opened it to read, or you are playing out of turn.
	 */
	const trayOpen = $derived((!!card && picking) || refOpen || outShown);
	/** Whom the play is aimed at, as the played card will say it. */
	const aimWords = $derived.by(() => {
		const names = aimTargets.map(nameOf).join(', ');
		const zone = table.scene.zones.find((z) => z.id === aimZone)?.name;
		if (zone) return ` → everyone in ${zone}${names ? `: ${names}` : ''}`;
		return names ? ` → ${names}` : '';
	});

	function closeTray() {
		refOpen = false;
		outOpen = false;
		if (card) done();
		else if (!picking) {
			// Read and put away: an action chosen while only looking should not
			// still be chosen when your turn comes.
			chosen = null;
			custom = '';
		}
	}

	/** The bar by the hand: a card picked, and a play for it to send. */
	const barShown = $derived(!wide && !!card && (needInitiative.length > 0 || picking));
	const cardName = $derived(card?.card ? (faces[card.card]?.name ?? 'Your card') : '');
	let barHeight = $state(0);

	/*
	 * The bar never covers the hand. The page gains room below it, and when a
	 * card is picked with the hand's bottom under where the bar sits, the page
	 * scrolls just enough to bring the hand clear of it.
	 */
	$effect(() => {
		if (!barShown || barHeight === 0) return;
		const handEl = document.getElementById('my-hand');
		if (!handEl) return;
		const overlap = handEl.getBoundingClientRect().bottom - (window.innerHeight - barHeight);
		if (overlap > 0) window.scrollBy({ top: overlap + 8 });
	});

	/*
	 * The page's passing notices sit at the foot of the screen too (PR #3), and
	 * over the bar they would print across the button. While the bar is up it
	 * says how tall it is, and the notice rises above it.
	 */
	$effect(() => {
		if (!barShown || barHeight === 0) return;
		const root = document.documentElement;
		root.style.setProperty('--ct-bar-h', `${barHeight}px`);
		return () => root.style.removeProperty('--ct-bar-h');
	});

	/** Out of turn plays out of turn, or, typed as a talent with its own picker, discards. */
	const outHow = $derived<How>(
		talent && !picking && (howNow === 'discard' || howNow === 'give') ? howNow : 'out'
	);

	/*
	 * A card handed to you (Counsel) is played to take the advice, so picking it
	 * up picks that action: the catalogue's, if it is one, or the words given.
	 */
	let lastPicked: string | null = null;
	$effect(() => {
		const picked = card?.card ?? null;
		if (picked === lastPicked) return;
		lastPicked = picked;
		const advice = picked ? table.counsel?.[picked] : undefined;
		if (!advice) return;
		const all = [
			...Object.values(catalogue.bySuit).flat(),
			...catalogue.anySuit,
			...catalogue.gmOnly
		];
		const named = all.find((a) => a.name.toLowerCase() === advice.action.toLowerCase());
		if (named) {
			chosen = named;
			custom = '';
		} else {
			chosen = null;
			custom = advice.action;
		}
	});

	function playTheFool() {
		if (!myFool) return;
		extras = [];
		onPick?.({ zone: hand, card: myFool });
		collecting = true;
		outOpen = true;
	}
</script>

<!--
	The one button that sends the picked card: Play as initiative, Play it, Put
	it down or Ready it. Rendered in one place at a time, so there is one thing
	to press: in its place in Your move, or, once a card is picked, in the bar
	pinned to the bottom of the screen (phase 33). Everyone in Session 14 forgot
	to press it, because it sat in Your move, well away from the hand they had
	just tapped.
-->
{#snippet primary()}
	{#if needInitiative.length > 0}
		{#each needInitiative as h (h)}
			<button
				type="button"
				class="ct-btn ct-btn--primary"
				disabled={busy || !card}
				onclick={() => card && send({ type: 'play-initiative', holder: h, from: card })}
			>
				{h === mySeatId ? 'Play as initiative' : `Initiative for ${nameOf(h)}`}
			</button>
		{/each}
	{:else if talent && picking}
		<button
			type="button"
			class="ct-btn ct-btn--primary"
			disabled={busy || !card || !label || (giving && !giveTo)}
			onclick={() =>
				card &&
				send(
					talentCommand(howNow, moment, {
						holder: giving ? mySeatId : actingNow,
						from: card,
						extras,
						label,
						aim,
						give
					})
				)}>{howButton[howNow]}</button
		>
	{:else if minorNow}
		{#if chosen?.play !== 'ready'}
			<button
				type="button"
				class="ct-btn ct-btn--primary"
				disabled={busy || !card || !label}
				onclick={() =>
					card &&
					send({
						type: 'declare-minor',
						holder: actingNow,
						from: card,
						label,
						...aimFields(aim),
						// Guard as a minor swaps the initiative when the minors turn
						// over (phase 33): sent from the pack's flag, as a turn's is.
						...(chosen?.play === 'initiative' ? { mode: 'guard' } : {})
					})}>Put it down</button
			>
		{/if}
		{#if chosen?.play === 'ready'}
			<button
				type="button"
				class={chosen?.play === 'ready' ? 'ct-btn ct-btn--primary' : 'ct-btn'}
				disabled={busy || !card || !label}
				onclick={() => card && send({ type: 'ready-minor', holder: actingNow, from: card, label })}
				>Ready it (keep it)</button
			>
		{/if}
	{:else}
		<button
			type="button"
			class="ct-btn ct-btn--primary"
			disabled={busy || !card || !label}
			onclick={() =>
				card &&
				send({
					type: 'play-turn',
					holder: actingNow,
					from: card,
					...(extras.length > 0 ? { extra: extras } : {}),
					action: label,
					...aimFields(aim),
					mode
				})}
		>
			{mode === 'ready' ? 'Ready it' : mode === 'guard' ? 'Make it my initiative' : 'Play it'}
		</button>
	{/if}
{/snippet}

{#snippet giveFields()}
	{#if giving}
		<!-- Counsel (phase 33): "yell advice to another adventurer and hand the
		     player a card from your hand". The suit should match the advice; the
		     table doesn't check. -->
		<div class="move__give">
			<label class="move__target">
				To
				<select class="ct-field" bind:value={giveTo}>
					<option value="">choose who</option>
					{#each others as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
				</select>
			</label>
			<label class="move__target">
				Advice
				<input
					class="ct-field"
					bind:value={giveAction}
					placeholder="Recover, Attack…"
					maxlength="60"
					autocomplete="off"
				/>
			</label>
			<label class="move__target">
				<input type="checkbox" bind:checked={giveInterrupt} />
				Spent a Resolve: they may play it as an interrupt
			</label>
		</div>
	{/if}
{/snippet}

<section class="move" class:move--wide={wide} aria-labelledby="move-heading">
	{#if trayOpen}
		<!--
			The menu, above the hand it belongs to. It opens when a card is picked
			and closes when the card is put down, so the fight is not under a
			permanent wall of buttons; "See the actions" opens it at any other time.
		-->
		<div class="move__tray">
			<button type="button" class="ct-btn ct-btn--quiet move__close" onclick={closeTray}
				>{card ? 'Put the card down' : 'Close the list'}</button
			>
			<Actions
				{catalogue}
				{faces}
				heldCard={card?.card ?? null}
				bind:chosen
				bind:custom
				asGm={isGmSeat}
				onTurn={!minorNow}
				{hows}
				{moment}
				bind:how
				{talents}
			>
				{#snippet aside()}
					{#if outShown}
						<!-- Always here mid-round, for the GM's groups as for a player (Card
						     Table Test 3, note 9). Ahead of the targets, so pressing "Out of
						     turn" visibly does something. -->
						<div class="move__out">
							<p class="ct-zone-label">Out of turn: the Fool, or an interrupt</p>
							<p class="move__how">
								{#if foolHeld}
									The Fool is picked up. Now pick its partner from your hand, choose the action, and
									play it out of turn.
								{:else}
									Played before the acting turn, on anybody's turn. The Fool goes with another card:
									pick the Fool, add its partner, choose the action.
								{/if}
							</p>
						</div>
					{/if}
					{#if picking && minorNow}
						<p class="move__how">
							Any minor action{actingNow !== mySeatId ? ` for ${nameOf(actingNow)}` : ''}? Choose it
							and a card — the suit must match, except for the GM — or pass. It stays face down
							until everyone has answered.
						</p>
					{/if}
					{#if picking || outShown}
						<!-- A minor Attack is aimed at somebody as much as a turn's is
						     (second live test): their initiative turns over when the minor
						     actions do. -->
						<AimPicker
							people={targets}
							zones={table.scene.zones}
							bind:targets={aimTargets}
							bind:inZone={aimZone}
						/>
						{@render giveFields()}
					{/if}
					{#if collecting}
						<p class="move__how">
							Now pick the other card from your hand; pick it again to leave it out. The first card
							stays chosen.
						</p>
					{/if}
				{/snippet}
			</Actions>
		</div>
	{/if}

	<div class="move__row">
		<div class="move__hand">{@render handArea()}</div>

		<div class="move__side">
			<h2 id="move-heading" class="ct-zone-label">Your move</h2>

			{#if card && (needInitiative.length > 0 || picking || outShown)}
				<!-- What is about to be sent, read back before the button that sends it. -->
				<p class="move__what" class:move__what--bar={barShown}>
					<strong>{cardName}</strong>{needInitiative.length > 0
						? ' — initiative'
						: label
							? ` — ${label}${aimWords}`
							: ' — choose an action'}{extras.length > 0 ? `, with ${extras.length} more` : ''}
				</p>
			{:else if needInitiative.length > 0}
				<p class="move__how">Pick a card from your hand for initiative, then:</p>
			{:else if picking && !minorNow}
				<p class="move__how">
					Your turn{actingNow !== mySeatId ? ` for ${nameOf(actingNow)}` : ''}: choose an action and
					a card, then play it — or skip.
				</p>
			{:else if picking && !trayOpen}
				<p class="move__how">
					Any minor action{actingNow !== mySeatId ? ` for ${nameOf(actingNow)}` : ''}? Choose it and
					a card — the suit must match, except for the GM — or pass. It stays face down until
					everyone has answered.
				</p>
			{:else if !picking && (step === 'turn' || step === 'minor')}
				<p class="move__how">Nothing for you to do just now.</p>
			{/if}

			{#if picking}
				{@const choices = minorNow ? minorMine : upMine}
				{#if choices.length > 1}
					<label class="move__acting">
						Acting:
						<select class="ct-field" bind:value={acting}>
							{#each choices as h (h)}<option value={h}>{nameOf(h)}</option>{/each}
						</select>
					</label>
				{/if}
			{/if}

			<div class="move__buttons move__controls">
				{#if !trayOpen || refOpen}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						aria-expanded={refOpen}
						onclick={() => (refOpen ? closeTray() : (refOpen = true))}
						>{refOpen ? 'Hide the actions' : 'See the actions'}</button
					>
				{/if}
				{#if midRound && myFool && !foolHeld}
					<button
						type="button"
						class="ct-btn"
						disabled={busy}
						aria-describedby="move-fool-note"
						onclick={playTheFool}>Play the Fool</button
					>
					<span hidden id="move-fool-note"
						>An extra turn, before anyone else's: the Fool and one more card.</span
					>
				{/if}
				{#if picking && minorNow}
					<button
						type="button"
						class="ct-btn"
						disabled={busy}
						onclick={() => send({ type: 'pass-minor', holders: [actingNow] })}>Pass</button
					>
					{#if minorMine.length > 1}
						<button
							type="button"
							class="ct-btn ct-btn--quiet"
							disabled={busy}
							onclick={() => send({ type: 'pass-minor', holders: minorMine })}
							>Pass for all of them</button
						>
					{/if}
				{:else if picking}
					{#if mode !== 'play'}
						<button
							type="button"
							class="ct-btn"
							disabled={busy || !card || !label}
							onclick={() =>
								card &&
								send({
									type: 'play-turn',
									holder: actingNow,
									from: card,
									action: label,
									...aimFields(aim),
									mode: 'play'
								})}>Play it face up instead</button
						>
					{/if}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						disabled={busy || !card}
						aria-pressed={collecting}
						onclick={() => (collecting = !collecting)}
						>{collecting ? 'Done adding cards' : 'Add a card to it'}</button
					>
					<button
						type="button"
						class="ct-btn"
						disabled={busy}
						onclick={() => send({ type: 'skip-turn', holder: actingNow })}>Skip this turn</button
					>
				{/if}
				{#if midRound}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						class:ct-btn--on={outOpen}
						aria-expanded={outOpen}
						onclick={() => (outOpen = !outOpen)}>Out of turn…</button
					>
				{/if}
				{#if outShown}
					{#if upMine.length === 0}
						<button
							type="button"
							class="ct-btn ct-btn--quiet"
							disabled={busy || !card}
							aria-pressed={collecting}
							onclick={() => (collecting = !collecting)}
							>{collecting ? 'Done adding cards' : 'Add a card to it'}</button
						>
					{/if}
					{#each mine as h (h)}
						<button
							type="button"
							class="ct-btn"
							disabled={busy || !card || !label}
							onclick={() =>
								card &&
								send(
									talentCommand(outHow, 'other', {
										holder: h,
										from: card,
										extras,
										label,
										aim,
										give
									})
								)}>{howButton[outHow]}{h !== mySeatId ? ` for ${nameOf(h)}` : ''}</button
						>
					{/each}
				{/if}
				{#if canShow}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						disabled={busy}
						onclick={() => send({ type: 'show-initiative', holder: mySeatId })}
						>Show my initiative</button
					>
				{/if}
				{#each myReadied as h (h)}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						disabled={busy}
						onclick={() => send({ type: 'use-readied', holder: h })}
						>Use {forWhom(h) === 'you' ? 'my' : `${nameOf(h)}'s`} readied card</button
					>
				{/each}
				{#each takeBackable as h (h)}
					<button
						type="button"
						class="ct-btn ct-btn--quiet"
						disabled={busy}
						onclick={() => send({ type: 'take-back', holder: h })}
						>Take it back{h !== mySeatId ? ` (${nameOf(h)})` : ''}</button
					>
				{/each}
				{#if !barShown && (needInitiative.length > 0 || picking)}
					{@render primary()}
				{/if}
			</div>
		</div>
	</div>

	{#if barShown}
		<div class="move__bar" bind:offsetHeight={barHeight} role="group" aria-label="The picked card">
			<span class="move__bar__what"
				><strong>{cardName}</strong>{needInitiative.length > 0
					? ' — initiative'
					: label
						? ` — ${label}`
						: ' — choose an action'}{extras.length > 0 ? `, with ${extras.length} more` : ''}</span
			>
			<span class="move__buttons">{@render primary()}</span>
		</div>
		<!-- Room for the bar, so nothing at the bottom of the page is under it. -->
		<div class="move__bar-room" style:block-size="{barHeight}px" aria-hidden="true"></div>
	{/if}
</section>

<style>
	.move {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-inline-size: 0;
	}
	.move h2 {
		margin: 0;
	}
	.move__row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 2rem;
		align-items: flex-end;
	}
	.move__hand {
		min-inline-size: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.5rem;
		align-items: flex-end;
	}
	.move__side {
		flex: 1 1 20rem;
		min-inline-size: 0;
		display: grid;
		gap: 0.5rem;
	}
	.move__how {
		margin: 0;
		font-size: 0.9rem;
		max-inline-size: 42rem;
	}
	/* What is about to be played: the loudest words in the dock after the cards. */
	.move__what {
		margin: 0;
		font-size: 1.1rem;
		text-wrap: balance;
	}
	.move__what strong,
	.move__bar__what strong {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-weight: 400;
	}
	/* The bar says it on a phone, right above the button; once is enough. */
	.move__what--bar {
		display: none;
	}
	.move__buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.move__acting,
	.move__target {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.9rem;
	}
	.move__tray {
		position: relative;
		/* On a phone the menu comes after the hand, where it has always been, so
		   picking a card never pushes the hand out from under the thumb. */
		order: 2;
		border-block-start: 1px solid var(--ct-rule);
		padding-block-start: 0.75rem;
	}
	.move__close {
		float: inline-end;
		margin-inline-start: 1rem;
	}
	.move__out {
		display: grid;
		gap: 0.3rem;
	}
	.move__out p {
		margin: 0;
	}
	.move__bar {
		position: fixed;
		inset-inline: 0;
		inset-block-end: 0;
		z-index: 3;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: center;
		justify-content: center;
		padding: 0.6rem 1rem calc(0.6rem + env(safe-area-inset-bottom));
		background: var(--ct-table);
		border-block-start: 1px solid var(--ct-rule-strong);
		box-shadow: 0 -2px 8px rgb(0 0 0 / 0.15);
	}
	.move__bar__what {
		font-size: 0.9rem;
	}
	.move__give {
		display: grid;
		gap: 0.3rem;
	}

	/*
	 * Wide: the hand is docked at the foot of the screen and this is the dock.
	 * The menu opens upward out of it, so the hand never moves; what you are
	 * about to play and the buttons that play it sit to the right of the cards,
	 * with the one filled button last, in the corner the eye and the pointer
	 * both come to rest in.
	 */
	.move--wide .move__tray {
		order: 0;
		border-block-start: 0;
		padding-block-start: 0;
		border-block-end: 1px solid var(--ct-rule);
		padding-block-end: 0.75rem;
		display: flex;
		flex-direction: column;
		max-block-size: min(28rem, calc(100dvh - var(--ct-top-h, 4rem) - 21rem));
		min-block-size: 9rem;
	}
	/* The menu scrolls inside the tray when the screen is short; the button
	   that closes it does not scroll away with it. */
	.move--wide .move__tray > :global(.actions) {
		flex: 1;
		min-block-size: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		/* Room for a focus ring at the edge of the scroller. */
		padding: 3px;
		margin: -3px;
	}
	.move--wide .move__close {
		float: none;
		position: absolute;
		inset-block-start: 0;
		inset-inline-end: 0;
		margin: 0;
		z-index: 1;
		background: var(--ct-table-low);
	}
	.move--wide .move__row {
		flex-wrap: nowrap;
	}
	.move--wide .move__hand {
		flex: 0 1 auto;
		max-inline-size: 62%;
	}
	.move--wide .move__side {
		justify-items: end;
		text-align: end;
	}
	.move--wide .move__controls {
		justify-content: flex-end;
	}
	.move--wide .move__side h2 {
		/* The dock is plainly yours; the heading stays for anyone navigating by
		   heading and is not drawn. */
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
