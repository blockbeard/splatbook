<!--
	The Challenge, one step at a time (phase 32).

	It used to be played by hand: a count the GM stepped, a minor-action window
	they opened and shut, a Sweep, and any card movable by anyone. The first
	live test (25 November 2026) found that nobody could tell what was going on.
	Now the round walks ch.7's steps — initiative, the count, the turn, minor
	actions, resolve — and "Your move" offers each person exactly what the step
	allows. Played cards go into the open, labelled with who and what for. The
	GM can move the round on at any point, and the table still never judges a
	value, a suit or a target.

	End of round is a button because the book is precise about what it clears:
	hands and initiative go, facedown (readied) cards stay in play.

	The layout (November 2026) is three bands on a wide screen. The round's
	state is in the bar at the top of the page (`RoundStatus`). The middle is
	the fight on the left, adventurers on one line and enemies on the next, and
	beside it a panel that stays put: who is in which zone, and the decks with
	their discards. Your hand is docked at the foot, with what you can do with
	it. Only the fight scrolls, so the hand, the zones and the discards are
	always on screen. A narrow screen stacks the same parts in one column.
-->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Avatar from './Avatar.svelte';
	import Card from './Card.svelte';
	import Hand from './Hand.svelte';
	import SeatName from './SeatName.svelte';
	import Pile from './Pile.svelte';
	import PileViewer from './PileViewer.svelte';
	import FatePile from './FatePile.svelte';
	import GmDraw from './GmDraw.svelte';
	import { gmDrawFacts } from './draw';
	import { mayReach } from '../engine/zones';
	import Scene from './Scene.svelte';
	import ZonePicker from './ZonePicker.svelte';
	import Creatures from './Creatures.svelte';
	import { partyOrder } from './seat-order';
	import YourMove from './YourMove.svelte';
	import { addsWords, readiedAdds } from './adds';
	import PlayArea from './PlayArea.svelte';
	import { cardsForAction, type Action } from './actions';
	import type { FaceIndex } from './faces';
	import type { ProjectedTable } from '$lib/card-table/client-types';
	import { createSelection, type Pick } from '$lib/card-table/selection';

	let {
		table,
		seats,
		faces,
		challengePack,
		mySeatId,
		canAct = false,
		busy = false,
		onCommand,
		token = '',
		onPicture
	}: {
		table: ProjectedTable;
		seats: { id: string; name: string; status: string; isGm: boolean }[];
		faces: FaceIndex;
		challengePack: {
			actions: import('./actions').ActionCatalogue;
			talents?: import('./talent').TalentsByPath;
			handSizes: {
				player: { default: number };
				gm: {
					base: number;
					modifiers: { id: string; label: string; amount: number; kind: 'toggle' | 'count' }[];
					mulligan: { label: string; note: string };
				};
			};
		};
		mySeatId: string | null;
		canAct?: boolean;
		busy?: boolean;
		onCommand: (command: unknown) => void;
		/** The room token, for fetching the scene's picture. */
		token?: string;
		/** Put up the scene's picture; resolves to why not, or null. */
		onPicture?: (dataUrl: string) => Promise<string | null>;
	} = $props();

	let selectedPick = $state<Pick | null>(null);
	const selection = createSelection(() => (selectedPick = selection.selected));

	// Seeded from the pack, then the GM's to change. The pack cannot move under a
	// live table — it is fixed for the deployment — so reading it once is right.
	// svelte-ignore state_referenced_locally
	let gmHand = $state(challengePack.handSizes.gm.base);
	// svelte-ignore state_referenced_locally
	let playerHand = $state(challengePack.handSizes.player.default);
	let newEnemy = $state('');
	let newEnemyCount = $state(1);
	/** Blank means "not tracking HD" — a number the GM did not type is not a zero. */
	let newEnemyHealth = $state<number | null>(null);
	let newEnemyDefense = $state<number | null>(null);
	/**
	 * Whether the deal panel is open — **local to this GM's browser**, never a
	 * table command. It is one person's view of their own controls, and putting
	 * it in the shared blob would open a panel on every screen at the table.
	 */
	// svelte-ignore state_referenced_locally
	let dealOpen = $state(table.round.step === 'deal');
	// svelte-ignore state_referenced_locally
	let lastStep = table.round.step;
	let chosenAction = $state<Action | null>(null);
	let customAction = $state('');
	/** Cards added to the one picked up, for a play of more than one card. */
	let extras = $state<Pick[]>([]);
	let collecting = $state(false);

	const isGm = $derived(canAct && table.gmSeat === mySeatId);
	/**
	 * Whether this seat runs the table: the GM, or anyone while nobody holds the
	 * GM seat — the same question the server asks.
	 */
	const runs = $derived(canAct && (!table.gmSeat || table.gmSeat === mySeatId));
	/** Ask what the server will, so nothing is offered that it would refuse. */
	const canPut = (zoneId: string) =>
		canAct && mySeatId !== null && mayReach(zoneId, mySeatId, runs, 'put');
	const canTake = (zoneId: string) =>
		canAct && mySeatId !== null && mayReach(zoneId, mySeatId, runs, 'take');

	/**
	 * The panel opens by itself whenever the round is waiting for a deal — a
	 * table that has never dealt, and again each time a round ends — and closes
	 * when the deal lands. It used to open on round zero only, so every later
	 * round began with the GM hunting for a closed panel.
	 *
	 * It reacts to the step *changing* into or out of the deal and to nothing
	 * else: an earlier draft opened it whenever the GM's hand was empty, which
	 * springs a panel over the table the moment they play their last card
	 * mid-round. Between those two moments it is the GM's to open, and stays
	 * where they put it.
	 */
	$effect(() => {
		const step = table.round.step;
		if (step === lastStep) return;
		const was = lastStep;
		lastStep = step;
		if (step === 'deal' || was === 'deal') dealOpen = step === 'deal';
	});

	/**
	 * Whether the screen is wide enough for the three bands. The stylesheet asks
	 * the same question; this is for the two things only script can do, which
	 * are sending the play button to the dock and telling the page's notices
	 * how tall the dock is.
	 */
	const wideScreen = new MediaQuery('min-width: 62rem');
	const wide = $derived(wideScreen.current);
	let dockHeight = $state(0);
	const hasHand = $derived(!!mySeatId && !!table.zones[`seat:${mySeatId}:hand`]);
	const docked = $derived(wide && hasHand);

	/*
	 * The page's passing notices sit at the foot of the screen, where the dock
	 * is. While the dock is up it says how tall it is, and the notice rises
	 * above it rather than printing across the hand.
	 */
	$effect(() => {
		if (!docked || dockHeight === 0) return;
		const root = document.documentElement;
		root.style.setProperty('--ct-bar-h', `${dockHeight}px`);
		return () => root.style.removeProperty('--ct-bar-h');
	});

	const myHand = $derived(mySeatId ? (table.zones[`seat:${mySeatId}:hand`]?.cards ?? []) : []);
	/**
	 * The other direction: with an action picked, the cards that pay for it lift
	 * in the hand. Empty when nothing is picked, so the hand is quiet by default.
	 */
	const litCards = $derived(
		chosenAction
			? cardsForAction(
					challengePack.actions,
					chosenAction,
					myHand.map((c) => faces[c]).filter(Boolean),
					{ asGm: isGm, minor: table.round.step === 'minor' }
				)
			: []
	);
	const admitted = $derived(seats.filter((s) => s.status === 'admitted'));
	/** Whoever runs the table sits with the enemies they play, not among the adventurers. */
	const gmSeats = $derived(admitted.filter((s) => s.isGm));
	/**
	 * The adventurers, with you first, then whoever stands in your zone, then
	 * the rest zone by zone (Chris, 28 November 2026), so your own seat is in
	 * the same place every round. See `seat-order.ts`.
	 */
	const party = $derived(
		partyOrder(
			admitted.filter((s) => !s.isGm),
			mySeatId,
			table.scene.at,
			table.scene.zones
		)
	);
	const zone = (id: string) => table.zones[id];
	/** The lines of the GM's draw the table can fill in itself. */
	const drawFacts = $derived(
		gmDrawFacts(table.opponents, admitted.filter((s) => !s.isGm && s.id !== table.gmSeat).length)
	);
	const nameOf = (id: string) => admitted.find((s) => s.id === id)?.name ?? 'Seat';
	/** The advice on a card handed to you (Counsel), shown under it in your hand. */
	const counselNotes = $derived(
		Object.fromEntries(
			Object.entries(table.counsel ?? {}).map(([card, advice]) => [
				card,
				`From ${nameOf(advice.from)}: ${advice.action}${advice.interrupt ? ', may interrupt' : ''}`
			])
		)
	);

	function select(pick: Pick) {
		if (!canTake(pick.zone)) return;
		// Adding cards to a play: a pick from your hand joins it, or leaves it.
		if (collecting && selectedPick && pick.zone === selectedPick.zone && pick.card) {
			if (pick.card === selectedPick.card) return;
			extras = extras.some((e) => e.card === pick.card)
				? extras.filter((e) => e.card !== pick.card)
				: [...extras, pick];
			return;
		}
		selection.select(pick);
	}

	function drop(zoneId: string) {
		if (!canPut(zoneId)) return;
		const move = selection.place(zoneId);
		if (move) onCommand({ type: 'move', from: move.from, to: move.to });
	}

	/*
	 * A discard opened to look through, as Decks mode has always allowed. The
	 * first live test found the Challenge's could not be opened at all.
	 */
	let openPile = $state<string | null>(null);
	let zoomed = $state<string | null>(null);
	let openedFrom: HTMLElement | null = null;

	function openPileFrom(id: string) {
		openedFrom = document.activeElement as HTMLElement | null;
		openPile = id;
	}

	function closePane() {
		openPile = null;
		openedFrom?.focus();
		openedFrom = null;
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		if (zoomed) zoomed = null;
		else if (openPile) closePane();
	}

	function addEnemy() {
		const name = newEnemy.trim();
		if (!name) return;
		const hd = (n: number | null) =>
			typeof n === 'number' && Number.isFinite(n)
				? Math.max(0, Math.min(99, Math.floor(n)))
				: undefined;
		onCommand({
			type: 'add-opponent',
			id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
			name,
			count: Math.max(1, Math.min(52, Math.floor(newEnemyCount || 1))),
			health: hd(newEnemyHealth),
			defense: hd(newEnemyDefense)
		});
		newEnemy = '';
		newEnemyCount = 1;
		newEnemyHealth = null;
		newEnemyDefense = null;
	}
</script>

<svelte:window onkeydown={onKey} />

{#snippet readied(seat: (typeof admitted)[number], position: 'turn' | 'minor')}
	{@const facedown = zone(`seat:${seat.id}:facedown`)}
	{@const declaredHere = table.facedown[`seat:${seat.id}:facedown`]}
	{#if declaredHere?.position === position && facedown.count > 0}
		<Card
			face={facedown.cards?.[0] ? (faces[facedown.cards[0]] ?? null) : null}
			faceDown
			sideways
			declared={`${declaredHere.label} · ${addsWords(readiedAdds(declaredHere.position))}`}
			pick={{ zone: facedown.id }}
			onSelect={() =>
				canAct && (seat.id === mySeatId || runs)
					? onCommand({ type: 'use-readied', holder: seat.id })
					: null}
		/>
	{/if}
{/snippet}

<!-- One seat: who, where, and the cards in front of them. The GM's own seat
     uses it too, on the enemies' line. -->
{#snippet seatBlock(seat: (typeof admitted)[number])}
	{@const init = zone(`seat:${seat.id}:initiative`)}
	{@const durable = zone(`seat:${seat.id}:durable`)}
	{@const inspiration = durable?.cards?.[0]}
	<section
		class="combatant"
		class:combatant--mine={seat.id === mySeatId}
		class:combatant--gm={seat.isGm}
	>
		<h3>
			<SeatName
				name={seat.name}
				isGm={seat.isGm}
				mine={seat.id === mySeatId}
				hand={zone(`seat:${seat.id}:hand`)?.count ?? 0}
				avatar
			/>
		</h3>
		{#if !seat.isGm}
			<ZonePicker
				who={seat.id}
				label={seat.name}
				zones={table.scene.zones}
				at={table.scene.at[seat.id]}
				disabled={!canAct || busy || (seat.id !== mySeatId && !runs)}
				{onCommand}
			/>
		{/if}

		{@render readied(seat, 'turn')}

		<div class="combatant__row">
			<!-- The GM plays initiative for each *enemy*, never for themselves —
			     ch.7 gives them no adventurer to act as — so their own seat has no
			     initiative slot for a card to land in by mistake. -->
			{#if !seat.isGm}
				<!-- Face down until its number comes up, it is named as a target, or
				     its holder shows it (phase 32): played through "Your move", never
				     dropped here, so a card meant for initiative cannot land in play. -->
				{#if init.count > 0}
					<Card
						face={init.cards?.[0] ? (faces[init.cards[0]] ?? null) : null}
						faceDown={!table.round.shown.includes(seat.id)}
						pick={{ zone: init.id }}
					/>
				{:else}
					<span class="slot slot--empty">Initiative</span>
				{/if}
			{/if}

			<!--
				Inspiration, in the fight where it gets spent.

				Ch.5's cards are held publicly and they survive both the Sweep and
				the end of a Challenge on purpose — so the one place they were
				invisible was the one place you would reach for one. Shown when a
				seat holds one, and offered as a slot when somebody is carrying a
				card, so it does not put an empty frame in front of every
				combatant for the whole fight.
			-->
			{#if inspiration}
				<Card
					face={faces[inspiration] ?? null}
					pick={{ zone: durable.id, card: inspiration }}
					selected={selectedPick?.zone === durable.id}
					onSelect={(p) => (selectedPick ? drop(durable.id) : select(p))}
				/>
			{:else if selectedPick && durable && runs}
				<button
					type="button"
					class="slot slot--drop"
					onclick={() => drop(durable.id)}
					aria-label={`Give ${seat.name} an inspiration card`}>Inspiration</button
				>
			{/if}
		</div>

		{@render readied(seat, 'minor')}
	</section>
{/snippet}

<div class="ch" class:ch--docked={docked} style:--ct-dock-h="{docked ? dockHeight : 0}px">
	<div class="ch__body">
		<div class="ch__main">
			<PlayArea {table} {seats} {faces} {mySeatId} {runs} {busy} {onCommand} />

			{#if isGm}
				<!--
					Dealing is a once-a-round decision that was taking the permanent first
					screen: on a phone the GM scrolled some 1,700px of checklist and fields
					before one card was visible, every round, forever. A native <details>
					rather than a hand-rolled panel, so the keyboard and the expanded/
					collapsed announcement come with it.
				-->
				<details class="ch__deal" bind:open={dealOpen}>
					<summary>Deal the round…</summary>
					<div class="ch__deal__body">
						<GmDraw
							base={challengePack.handSizes.gm.base}
							modifiers={challengePack.handSizes.gm.modifiers}
							facts={drawFacts}
							bind:value={gmHand}
						/>
						<div class="ch__deal__go">
							<label>
								Each player draws
								<input
									type="number"
									min="0"
									max="20"
									class="ct-field ct-field--number"
									bind:value={playerHand}
								/>
							</label>
							<!-- The one action this panel exists for, so it is the one filled
							     button on it — which is also what tells it apart from the summary
							     above, which says nearly the same words and opens rather than
							     acts. -->
							<button
								type="button"
								class="ct-btn ct-btn--primary"
								disabled={busy}
								onclick={() => onCommand({ type: 'begin-round', playerHand, gmHand })}
							>
								Deal the round
							</button>
						</div>
					</div>
				</details>
			{/if}

			<!--
				Two lines, the adventurers and what they are fighting (Chris, 28
				November 2026). They were one grid, in the order people sat down, so
				the enemy a player was looking for was wherever the last adventurer
				happened to end.
			-->
			<section class="ch__line" aria-labelledby="ch-adventurers">
				<h2 id="ch-adventurers" class="ct-zone-label">Adventurers</h2>
				{#if party.length === 0}
					<p class="ch__nobody">Nobody has sat down yet.</p>
				{:else}
					<div class="ch__combatants">
						{#each party as seat (seat.id)}
							{@render seatBlock(seat)}
						{/each}
					</div>
				{/if}
			</section>

			<section class="ch__line" aria-labelledby="ch-enemies">
				<h2 id="ch-enemies" class="ct-zone-label">Enemies</h2>
				<div class="ch__foes">
					{#each table.opponents as enemy (enemy.id)}
						{@const init = zone(`opponent:${enemy.id}:initiative`)}
						<section class="combatant combatant--enemy">
							<h3>
								<Avatar name={enemy.name} />
								{enemy.name}
								{#if isGm}
									<button
										type="button"
										class="tag-btn"
										onclick={() => onCommand({ type: 'remove-opponent', id: enemy.id })}
										>remove</button
									>
								{/if}
							</h3>
							<div class="combatant__enemy">
								<div class="combatant__row">
									{#if init.count > 0}
										<div class="combatant__init">
											<Card
												face={init.cards?.[0] ? (faces[init.cards[0]] ?? null) : null}
												faceDown={!table.round.shown.includes(enemy.id)}
												pick={{ zone: init.id }}
											/>
											<!-- The GM's, for when a player attacks this group: "flip your
											     Initiative card face up" holds for enemies too, and Session 14
											     had no way to (phase 33). -->
											{#if runs && !table.round.shown.includes(enemy.id)}
												<button
													type="button"
													class="tag-btn"
													disabled={busy}
													onclick={() => onCommand({ type: 'show-initiative', holder: enemy.id })}
													>Turn over<span class="sr-only"> {enemy.name}'s initiative</span></button
												>
											{/if}
										</div>
									{:else}
										<span class="slot slot--empty">Initiative</span>
									{/if}
									{#if table.facedown[`opponent:${enemy.id}:facedown`] && zone(`opponent:${enemy.id}:facedown`).count > 0}
										{@const readiedCard = zone(`opponent:${enemy.id}:facedown`)}
										<Card
											face={readiedCard.cards?.[0] ? (faces[readiedCard.cards[0]] ?? null) : null}
											faceDown
											sideways
											declared={`${table.facedown[readiedCard.id].label} · ${addsWords(readiedAdds(table.facedown[readiedCard.id].position))}`}
											pick={{ zone: readiedCard.id }}
											onSelect={() =>
												runs ? onCommand({ type: 'use-readied', holder: enemy.id }) : null}
										/>
									{/if}
								</div>
								<!-- Beside the cards on a wide screen and below them on a narrow
								     one: the turn first, the bookkeeping after it. -->
								<div class="combatant__creatures">
									<Creatures group={enemy} {table} isGm={runs} {canAct} {busy} {onCommand} />
								</div>
							</div>
						</section>
					{/each}

					{#each gmSeats as seat (seat.id)}
						{@render seatBlock(seat)}
					{/each}

					{#if isGm}
						<!-- With the combatants, not with the deal: an enemy arriving is a thing
						     that happens to this row, and it read as a pair with "Deal the round"
						     only because the two were put side by side. -->
						<section class="combatant combatant--add">
							<h3>Add an enemy</h3>
							<form class="add-enemy" onsubmit={(e) => (e.preventDefault(), addEnemy())}>
								<label class="sr-only" for="new-enemy">Enemy name</label>
								<input
									id="new-enemy"
									class="ct-field"
									bind:value={newEnemy}
									placeholder="Zombie"
									autocomplete="off"
								/>
								<label>
									How many
									<input
										type="number"
										min="1"
										max="52"
										class="ct-field ct-field--number"
										bind:value={newEnemyCount}
									/>
								</label>
								<!-- Once for the type: every creature in the group starts with these.
								     Left blank, the group's HD is simply not tracked. -->
								<label>
									Health
									<input
										type="number"
										min="0"
										max="99"
										class="ct-field ct-field--number"
										bind:value={newEnemyHealth}
									/>
								</label>
								<label>
									Defense
									<input
										type="number"
										min="0"
										max="99"
										class="ct-field ct-field--number"
										bind:value={newEnemyDefense}
									/>
								</label>
								<button type="submit" class="ct-btn" disabled={busy || newEnemy.trim() === ''}
									>Add</button
								>
							</form>
							<!-- The GM's call, table-wide: Chris was undecided whether players
							     should see enemy Health, so it is a switch, shown by default. -->
							<label class="health-switch">
								<input
									type="checkbox"
									checked={table.enemyHealth !== 'hidden'}
									disabled={busy}
									onchange={(e) =>
										onCommand({ type: 'enemy-health', shown: e.currentTarget.checked })}
								/>
								Players see enemy Health
							</label>
						</section>
					{/if}
				</div>
			</section>
		</div>

		<!--
			What you look up rather than act on, in a panel that does not scroll
			away: where everybody is, and the decks with their discards. Both used
			to be bands across the page, above the fight, and "where is the discard
			pile" was a question asked out loud.
		-->
		<aside class="ch__side">
			<Scene {table} {seats} {mySeatId} {isGm} {busy} {onCommand} {token} {onPicture} />

			<!-- The decks, and not merely their counts.
			     Showing the numbers proved the shared-deck promise — they do not reset
			     when the mode changes — but it left the Challenge with nowhere to put a
			     card. The book asks for that on its own terms: the GM discards a card
			     for a Favour, and anyone who plays the wrong card wants it off the
			     table. Real piles here mean every card in a Challenge can go where a
			     card can go, without leaving the Challenge to do it. -->
			<section class="ch__decks" aria-labelledby="ch-decks">
				<div class="ch__decks__head">
					<h2 id="ch-decks" class="ct-zone-label">Decks</h2>
					{#if canAct}
						<!-- A Test of Fate, in a fight as out of one (phase 33): Session 14 had
						     no way to take one in a Challenge. The top of the player deck, onto
						     the turned-over pile below, where anyone can see what it came to. -->
						<button
							type="button"
							class="ct-btn ch__fate-btn"
							disabled={busy}
							onclick={() => onCommand({ type: 'move', from: { zone: 'deck:player' }, to: 'fate' })}
						>
							Test of Fate
						</button>
					{/if}
				</div>
				{#if table.round.foolDrawn}
					<p class="ch__fool">The Fool is out — both decks shuffle at the end of the round.</p>
				{/if}
				<div class="ch__piles">
					{#each [['player', 'Player'], ['gm', 'GM']] as [deck, who] (deck)}
						<Pile
							zone={zone(`deck:${deck}`)}
							label={`${who} deck`}
							{faces}
							compact
							selected={selectedPick}
							droppable={selectedPick !== null}
							onSelect={select}
							onDrop={drop}
						/>
						<Pile
							zone={zone(`discard:${deck}`)}
							label={`${who} discard`}
							{faces}
							compact
							selected={selectedPick}
							droppable={selectedPick !== null}
							onSelect={select}
							onDrop={drop}
							onOpen={(id) => openPileFrom(id)}
						/>
					{/each}
				</div>
			</section>

			{#if zone('fate')?.count > 0}
				<FatePile
					zone={zone('fate')}
					{faces}
					selected={selectedPick}
					locked={busy || !canAct}
					onSelect={select}
					onClear={() => onCommand({ type: 'clear-fate' })}
				/>
			{/if}
		</aside>
	</div>

	<!-- Only with the hand actually on the table. A seat's zones arrive with the
	     poll that admits it, and drawing a hand that is not there yet threw and
	     froze the page (25 November 2026). -->
	{#if mySeatId && zone(`seat:${mySeatId}:hand`)}
		<div class="ch__hand" id="your-hand" bind:offsetHeight={dockHeight}>
			<YourMove
				{table}
				{seats}
				{faces}
				catalogue={challengePack.actions}
				talents={challengePack.talents ?? {}}
				{mySeatId}
				{runs}
				{busy}
				{wide}
				selected={selectedPick}
				bind:chosen={chosenAction}
				bind:custom={customAction}
				bind:extras
				bind:collecting
				{onCommand}
				onDone={() => {
					extras = [];
					collecting = false;
					selection.clear();
				}}
				onPick={(pick) => selection.select(pick)}
			>
				{#snippet hand()}
					<div id="my-hand">
						<!-- Says how it is ordered: a player in Session 14 wondered whether their
						     hand had been shuffled (phase 33). -->
						<p class="ct-zone-label ch__hand__label">
							{nameOf(mySeatId)} — your hand · sorted by value
						</p>
						<Hand
							zone={zone(`seat:${mySeatId}:hand`)}
							{faces}
							grouped={table.gmSeat === mySeatId}
							selected={selectedPick}
							lit={litCards}
							notes={counselNotes}
							onSelect={select}
							onDrop={drop}
						/>
					</div>
					{#if isGm}
						<!--
							Judged holding the hand — "discard and draw again when it is mostly
							greater dooms" — so it belongs here, beside the doom grouping that
							answers the question, and not in the deal panel, which has closed by
							the time anyone can decide this.
						-->
						<p class="ch__mulligan">
							<button
								type="button"
								class="ct-btn ct-btn--quiet"
								disabled={busy}
								onclick={() => onCommand({ type: 'mulligan' })}
							>
								{challengePack.handSizes.gm.mulligan.label}
							</button>
							<span>{challengePack.handSizes.gm.mulligan.note}</span>
						</p>
					{/if}
				{/snippet}
			</YourMove>
		</div>
	{/if}

	{#if openPile}
		<PileViewer
			pile={zone(openPile)}
			{faces}
			selected={selectedPick}
			hint="Pick a card up to move it, or look closer."
			bind:zoomed
			onSelect={select}
			onClose={closePane}
		/>
	{/if}
</div>

<style>
	.ch {
		display: flex;
		flex-direction: column;
		min-inline-size: 0;
	}
	.ch__body {
		display: grid;
		gap: 1.25rem;
		padding: 1.25rem;
	}
	.ch__main {
		display: grid;
		gap: 1.5rem;
		align-content: start;
		min-inline-size: 0;
	}
	.ch__side {
		display: grid;
		gap: 1.5rem;
		align-content: start;
		min-inline-size: 0;
	}
	.ch__line {
		display: grid;
		gap: 0.6rem;
	}
	/* A line's name, ruled off: the two lines are the page's structure, so they
	   are drawn as such rather than left to a gap. */
	.ch__line > h2 {
		margin: 0;
		padding-block-end: 0.3rem;
		border-block-end: 1px solid var(--ct-rule);
		font-size: var(--ct-step-body);
		color: var(--ct-mark);
	}
	.ch__nobody {
		margin: 0;
		color: var(--ct-quiet);
	}
	/* The deal panel. Closed it is one line; open it is what it always was. */
	.ch__deal > summary {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		cursor: pointer;
		inline-size: fit-content;
		padding: 0.5rem 0.9rem;
		min-block-size: 2.75rem;
		display: flex;
		align-items: center;
		border: 1px solid var(--ct-rule-strong);
		border-radius: 3px;
		color: var(--ct-mark);
	}
	.ch__deal[open] > summary {
		margin-block-end: 0.75rem;
	}
	.ch__deal__body {
		display: flex;
		gap: 1.5rem;
		flex-wrap: wrap;
		align-items: flex-start;
	}
	.ch__deal__go {
		display: grid;
		gap: 0.5rem;
		align-content: start;
	}
	/* Beside the hand it judges, not under it: the dock has width to spare
	   and no height. */
	.ch__mulligan {
		margin: 0;
		display: grid;
		gap: 0.35rem;
		justify-items: start;
		max-inline-size: 16rem;
	}
	.ch__mulligan span {
		color: var(--ct-quiet);
		font-size: 0.8rem;
	}
	.add-enemy {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.ch__decks {
		display: grid;
		gap: 0.6rem;
	}
	.ch__decks__head {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.ch__decks__head h2 {
		margin: 0;
		font-size: var(--ct-step-body);
		color: var(--ct-mark);
	}
	.ch__fool {
		margin: 0;
		color: var(--ct-mark);
		font-size: 0.85rem;
	}
	/* Deck beside its discard, players' over the GM's. */
	.ch__piles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem 0.5rem;
	}
	/*
	 * A grid with fixed tracks, not a wrapping flex row.
	 *
	 * The combatants reflowed whenever a drop target or a declare button
	 * appeared, so names slid between rows under the cursor — and an initiative
	 * card went onto the wrong seat because of it. Fixed columns mean the layout
	 * cannot move while somebody is aiming at it.
	 */
	.ch__combatants {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 1.25rem 1.5rem;
		align-items: start;
	}
	/* The enemies' line: each group takes the room its creatures need, and the
	   GM's own seat and the form for adding a group sit at its end. */
	.ch__foes {
		display: flex;
		flex-wrap: wrap;
		gap: 1.25rem 2rem;
		align-items: flex-start;
	}
	.combatant {
		/*
		 * A heading and one row of cards, and no more.
		 *
		 * This used to reserve six rem above a card's height, for controls that
		 * came and went — and the tallest of those, the two "Play facedown"
		 * buttons and their note, could only ever appear on *one* combatant.
		 * With that block moved down to the hand, nothing that appears on
		 * *selection* changes a combatant's height any more — the drop slot and
		 * the inspiration slot are card-sized and sit inside a row that already
		 * reserves a card's height. What is left is a floor, so a fight keeps a
		 * regular rhythm instead of ragged boxes.
		 */
		min-block-size: calc(var(--ct-card-h) + 3rem);
		min-inline-size: 0;
	}
	.combatant--enemy {
		flex: 1 1 26rem;
	}
	.combatant--gm,
	.combatant--add {
		flex: 0 1 auto;
		min-block-size: 0;
	}
	.combatant--add {
		max-inline-size: 26rem;
	}
	.combatant h3 {
		font-family: 'IM Fell English', Georgia, serif;
		font-weight: 400;
		font-size: 1rem;
		margin: 0 0 0.5rem;
		display: flex;
		gap: 0.4rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.combatant--enemy h3 {
		font-size: 1.15rem;
	}
	.combatant__row {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		margin-block-start: 0.5rem;
	}
	/* An enemy group: its initiative on the left, its creatures running across
	   beside it. Stacked when there is no room for the two side by side. */
	.combatant__enemy {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1rem;
		align-items: flex-start;
	}
	.combatant__enemy .combatant__row {
		margin-block-start: 0;
	}
	.combatant__creatures {
		flex: 1 1 14rem;
		min-inline-size: 0;
	}
	.combatant__init {
		display: grid;
		gap: 0.25rem;
		justify-items: center;
	}
	.slot--drop {
		border-style: solid;
		border-color: var(--ct-rule-strong);
		color: var(--ct-mark);
	}
	.health-switch {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-block-size: 2.75rem;
		font-size: 0.9rem;
	}
	.health-switch input {
		inline-size: 1.1rem;
		block-size: 1.1rem;
	}
	/* An empty slot that is somebody else's to fill: the same shape, nothing to press. */
	.slot.slot--empty {
		display: grid;
		place-items: center;
		cursor: default;
	}
	.slot {
		inline-size: var(--ct-card-w);
		block-size: var(--ct-card-h);
		border: 1px dashed var(--ct-rule);
		border-radius: var(--ct-radius);
		background: none;
		color: var(--ct-quiet);
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-size: 0.7rem;
		cursor: pointer;
	}
	/* Not one of the three tiers: it is a word inside a heading, and giving it
	   the tiers' 44px floor would inflate the row it sits in. An underline is
	   what identifies it. */
	.tag-btn {
		background: none;
		border: 0;
		font: inherit;
		font-size: 0.7rem;
		color: var(--ct-quiet);
		text-decoration: underline;
		cursor: pointer;
		min-block-size: auto;
	}
	/* Buttons take their look from `.ct-btn` in table.css; what is left here is
	   layout. Fields take their look and their width from `.ct-field`. */
	label {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.9rem;
	}
	.ch__hand {
		scroll-margin-block-start: calc(var(--guide-h, 6rem) + 0.75rem);
		border-block-start: 1px solid var(--ct-rule-strong);
		padding: 0.75rem 1.25rem 1rem;
	}
	.ch__hand__label {
		margin: 0;
	}

	/*
	 * Wide: three bands. The bar above is the page's; this is the middle and the
	 * foot. The fight scrolls with the page, the panel beside it holds its place
	 * under the bar, and the hand holds the foot of the screen.
	 *
	 * Sticky rather than fixed, and the page still the thing that scrolls: a
	 * fixed-height surface inside the app's own header and footer would need the
	 * shell to know about it, and a hand that is merely stuck to the bottom of
	 * its own table cannot end up covering something it does not belong to.
	 */
	@media (min-width: 62rem) {
		.ch {
			/* At least the height of the screen under the bar, so a short fight
			   still has its hand at the foot rather than halfway up. */
			min-block-size: calc(100dvh - var(--ct-top-h, 0px));
		}
		.ch__body {
			flex: 1;
			grid-template-columns: minmax(0, 1fr) 19.5rem;
			gap: 0;
			padding: 0;
			align-items: start;
		}
		.ch__main {
			padding: 1rem 1.25rem 1.5rem;
		}
		.ch__main {
			align-self: stretch;
			border-inline-end: 1px solid var(--ct-rule-strong);
		}
		.ch__side {
			position: sticky;
			inset-block-start: var(--ct-top-h, 0px);
			max-block-size: calc(100dvh - var(--ct-top-h, 0px) - var(--ct-dock-h, 0px));
			overflow-y: auto;
			overscroll-behavior: contain;
			padding: 1rem 1.25rem 1.5rem 1rem;
		}
		.ch__hand {
			position: sticky;
			inset-block-end: 0;
			z-index: 3;
			background: var(--ct-table-low);
			border-block-start: 1px solid var(--ct-mark);
		}
	}
</style>
