<!--
	A card table.

	Three states, and which one you are in is the first thing the page answers:
	you have no seat and can ask for one; you have asked and are waiting; or you
	are sitting down and can play. Watching without a seat is allowed — somebody
	should be able to open the link and see what is going on before deciding to
	join — but acting is not.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import DecksMode from '$lib/games/hmtw/table/DecksMode.svelte';
	import ChallengeMode from '$lib/games/hmtw/table/ChallengeMode.svelte';
	import RoundStatus from '$lib/games/hmtw/table/RoundStatus.svelte';
	import { buildFaces } from '$lib/games/hmtw/table/faces';
	import { pollingTransport } from '$lib/card-table-sync';
	import { fetchSince, newRequestKey, sendCommand } from '$lib/card-table/client';
	import { sendPicture } from '$lib/card-table/picture';
	import type { TableSnapshot } from '$lib/card-table/client-types';
	import { reverseOf, type PublicEvent } from '$lib/games/hmtw/table/undo';
	import { announce } from '$lib/games/hmtw/table/announce';
	import { MAX_SEAT_NAME_LENGTH } from '$lib/card-table-limits';
	import type { ProjectedTable } from '$lib/card-table/client-types';
	import '$lib/games/hmtw/table/table.css';

	let { data, form } = $props();

	const faces = $derived(buildFaces(data.pack['data/deck.json'] as never));

	// Seeded from the server render, then owned by the poll. `data` is reactive —
	// joining a seat reloads it — so an effect below adopts a server view that
	// has moved ahead of ours rather than leaving the page a second behind.
	// svelte-ignore state_referenced_locally
	let version = $state(data.view.version);
	// svelte-ignore state_referenced_locally
	let table = $state(data.view.state as ProjectedTable);
	// The roster moves without the version moving — somebody asking for a seat
	// writes no card — so it is its own state, refreshed by every poll.
	// svelte-ignore state_referenced_locally
	let seats = $state(data.view.seats);
	// svelte-ignore state_referenced_locally
	let polledSeatId = $state<string | null>(data.view.seatId);
	/**
	 * The server's fingerprint of the roster in `seats`, sent back with each
	 * poll so an unchanged table can be answered without being loaded. Not
	 * reactive — nothing renders it — and only ever replaced together with
	 * `seats`, so the two cannot drift: a stamp newer than the roster on screen
	 * would tell the server this client had seen a change it had not.
	 */
	// svelte-ignore state_referenced_locally
	let rosterStamp: string | undefined = data.view.stamp;
	function takeRoster(view: { seats?: typeof seats; stamp?: string }) {
		if (!view.seats) return;
		seats = view.seats;
		rosterStamp = view.stamp;
	}
	let busy = $state(false);
	/**
	 * What has happened since this page opened.
	 *
	 * Only since: the page load asks for no history, so "put that card back"
	 * can only reverse a move somebody here actually saw. Trimmed to a short
	 * tail because nothing reads further back than the most recent move.
	 */
	let events = $state<PublicEvent[]>([]);
	/**
	 * A passing word, or a standing one. Losing a race is passing — it clears
	 * itself, because "someone got there first" is news for a moment and clutter
	 * after that. A table that has stopped taking cards is standing, and stays.
	 */
	let notice = $state<{ text: string; passing: boolean } | null>(null);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;
	/**
	 * The last thing worth saying out loud, held in one of two live regions.
	 *
	 * Two, alternating, because a region whose text does not change is not
	 * announced — and "Grimwold played a card" twice running is an ordinary
	 * thing to happen at a table and exactly the moment silence would mislead.
	 * Writing into whichever region is currently empty makes every announcement
	 * a change, without timers or a re-render trick to get the timing right.
	 */
	let saidA = $state('');
	let saidB = $state('');
	let sayInA = true;

	function sayAloud(text: string) {
		if (sayInA) {
			saidA = text;
			saidB = '';
		} else {
			saidB = text;
			saidA = '';
		}
		sayInA = !sayInA;
	}

	// A passing note outliving the page it belonged to is nobody's idea of tidy.
	$effect(() => () => clearTimeout(noticeTimer));

	function say(text: string, passing: boolean) {
		clearTimeout(noticeTimer);
		notice = { text, passing };
		if (passing) noticeTimer = setTimeout(() => (notice = null), 4000);
	}

	const EVENT_TAIL = 40;
	/** The highest event version already folded in — the tail's own cursor. */
	let seenTo = $state(0);
	/**
	 * Fold new events onto the tail, in order, once each.
	 *
	 * A poll and a command overlap freely: a poll asking from v4 can come back
	 * with v5 and v6 *after* the reply to our own command already added v5, v6
	 * and v7. Appending blind would leave v6 as the last thing that happened and
	 * "put that card back" would reverse the wrong move. Versions only ever go
	 * up, so the cursor settles it.
	 */
	function remember(incoming: PublicEvent[] | undefined) {
		const fresh = (incoming ?? []).filter((e) => e.version > seenTo);
		if (fresh.length === 0) return;
		fresh.sort((a, b) => a.version - b.version);
		seenTo = fresh[fresh.length - 1].version;
		events = [...events, ...fresh].slice(-EVENT_TAIL);
		// Everything on this table moves because somebody else moved it. Sighted
		// players catch that from the corner of an eye; this is the same news for
		// anyone who cannot, and the count-up in particular is how the table says
		// your turn has come.
		const heard = announce(fresh, (id) => seats.find((s) => s.id === id)?.name ?? 'Someone', {
			viewer: table.viewer,
			upNow: table.upNow,
			opponents: table.opponents
		});
		if (heard) sayAloud(heard);
	}

	$effect(() => {
		if (data.view.version > version) {
			version = data.view.version;
			table = data.view.state as ProjectedTable;
		}
	});

	/**
	 * Whose seat this is, and whether it is sitting — read from the *polled*
	 * roster rather than the page load.
	 *
	 * Taking it from `data` meant being let in did nothing until you reloaded:
	 * the GM admitted you, the roster updated, and your own client carried on
	 * believing it was still waiting. The sync already carries both the roster
	 * and your seat id, so this follows them.
	 */
	const mySeatId = $derived(polledSeatId ?? data.mySeat?.id ?? null);
	const mySeat = $derived(seats.find((s) => s.id === mySeatId) ?? null);
	const admitted = $derived(mySeat?.status === 'admitted');
	/**
	 * Your seat at the table, once the GM has let you in — and not before. A
	 * seat waiting to be let in has no zones yet, and the Challenge drew a hand
	 * for it anyway, threw, and stopped updating: a player who asked for a seat
	 * mid-Challenge saw no cards until they reloaded (25 November 2026).
	 */
	const seatedId = $derived(admitted ? mySeatId : null);
	const isGm = $derived(admitted && table.gmSeat === mySeatId);
	/** The GM, or anyone at the table while nobody holds the GM's seat. */
	const runs = $derived(admitted && (!table.gmSeat || table.gmSeat === mySeatId));
	const challengePack = $derived(data.pack['data/challenge.json'] as never);

	/** How tall the bar at the top is, for whatever is pinned under it. */
	let topHeight = $state(0);
	/** How tall the pinned guide is on a phone, so a jump can land clear of it. */
	let guideHeight = $state(0);

	/** The move that would put the last card back, if it is one you may make. */
	const reversal = $derived(
		admitted ? reverseOf(events, mySeatId, !table.gmSeat || table.gmSeat === mySeatId) : null
	);

	onMount(() => {
		const token = data.token;
		const transport = pollingTransport({
			fetchSince: (v) => fetchSince(token, v, rosterStamp),
			onUpdate: (snapshot) => {
				version = snapshot.version;
				table = snapshot.state as ProjectedTable;
				takeRoster(snapshot);
				if (snapshot.seatId) polledSeatId = snapshot.seatId;
				remember(snapshot.events);
			},
			isHidden: () => document.hidden,
			// A Challenge is where a beat of delay shows, so it is asked about more
			// often. The decks are too for two minutes after any change, which the
			// transport tracks itself.
			isBusy: () => table.mode === 'challenge',
			version
		});
		transport.start();
		return () => transport.stop();
	});

	/**
	 * Leaving a Challenge sweeps the table to the discards, so it asks first.
	 * This is the one control here that destroys work, and a misclick costing a
	 * readied Dodge and five hands is how people stop trusting an app.
	 */
	function leaveChallenge() {
		if (table.mode === 'decks') return;
		const ok = confirm(
			'End the Challenge? Every card on the table goes to the discards. Inspiration cards stay.'
		);
		if (ok) run({ type: 'set-mode', mode: 'decks' });
	}

	/** Everything back in the decks, shuffled. Destroys work, so it asks first. */
	function resetTable() {
		const ok = confirm(
			'Reset the table? Every card goes back into the decks and both are shuffled — hands, inspiration, enemies and all.'
		);
		if (ok) run({ type: 'reset-table' });
	}

	/**
	 * Put up the scene's picture. Not a command — the bytes go to their own
	 * endpoint — but it answers with the table like one, so it lands the same
	 * way. Returns why not, for the scene panel to say, or null.
	 */
	async function putPicture(dataUrl: string): Promise<string | null> {
		const reply = await sendPicture(data.token, dataUrl);
		if (!reply.ok) {
			return reply.reason === 'too-large'
				? 'That picture is too large, even made smaller.'
				: 'The table did not take that picture. Try again?';
		}
		const view = reply.view as TableSnapshot;
		version = view.version;
		table = view.state as ProjectedTable;
		takeRoster(view);
		remember(view.events);
		return null;
	}

	/**
	 * Step commands that try again on a conflict (phase 32). With four people
	 * pressing at once — everyone playing initiative, everyone answering minor
	 * actions — most presses would otherwise bounce, and the person would have
	 * to press again. Retrying these is safe because the server re-checks the
	 * round on every try: a turn played after the round moved on is refused as
	 * not yours, not played twice. Not a card move, where two hands on one card
	 * is a real conflict; and not the GM's "move on", which on a changed table
	 * could skip somebody.
	 */
	const RETRIES = new Set([
		'play-initiative',
		'play-turn',
		'skip-turn',
		'play-out-of-turn',
		// Phase 33: a discard for an ability and a card handed over. Safe for the
		// same reason, since the server checks again that the card is still in
		// the hand it came from.
		'discard-for',
		'give-card',
		'declare-minor',
		'ready-minor',
		'pass-minor',
		'show-initiative',
		'use-readied',
		'drop-readied',
		'take-back'
	]);

	async function catchUp() {
		// Asking from our own version rather than zero keeps the event tail the
		// recent end of the log instead of the oldest fifty. A catch-up that
		// fails is a dropped poll: the next one tries again.
		const fresh = await fetchSince(data.token, version, rosterStamp).catch(() => null);
		if (fresh) {
			version = fresh.version;
			table = fresh.state as ProjectedTable;
			takeRoster(fresh);
			remember(fresh.events);
		}
	}

	async function run(command: unknown) {
		if (busy) return;
		busy = true;
		try {
			await send(command);
		} finally {
			// However it ended. A press that never released this left the page
			// refusing every later one until a reload (Session 14, phase 33).
			busy = false;
		}
	}

	async function send(command: unknown) {
		clearTimeout(noticeTimer);
		notice = null;
		// One key per intent, reused if we retry: the server treats it as a lock,
		// so regenerating it on a retry would move two cards for one click.
		const key = newRequestKey();
		const kind = (command as { type?: string })?.type ?? '';
		let reply = await sendCommand(data.token, command, version, key);
		if (!reply.ok && reply.reason === 'unanswered') {
			// Once more, with the same key: if the first one landed after all, the
			// server replays its answer rather than running it twice.
			reply = await sendCommand(data.token, command, version, key);
		}
		for (
			let attempt = 0;
			attempt < 3 && !reply.ok && reply.reason === 'conflict' && RETRIES.has(kind);
			attempt++
		) {
			await catchUp();
			reply = await sendCommand(data.token, command, version, key);
		}
		if (reply.ok && reply.view) {
			version = reply.view.version;
			table = reply.view.state as ProjectedTable;
			takeRoster(reply.view);
			remember(reply.view.events);
		} else if (
			reply.reason === 'conflict' ||
			// A Health or Defense change that found its number already moved: the
			// same news as a card somebody else picked up first.
			(reply.reason === 'rejected' && reply.detail === 'stale')
		) {
			// Ordinary: two people reached for the same thing and one of them got
			// there first. Catch up and let them look, rather than telling them off.
			await catchUp();
			say('Someone got there first. This is the table as it stands now.', true);
		} else if (
			reply.reason === 'rejected' &&
			['wrong-step', 'moved-on', 'not-up', 'already-answered', 'nothing-to-take-back'].includes(
				reply.detail ?? ''
			)
		) {
			// The round moved on under a page a poll behind: say so, and show it.
			await catchUp();
			say('The round has moved on. This is the table as it stands now.', true);
		} else if (
			reply.reason === 'rejected' &&
			['not-yours', 'gm-only'].includes(reply.detail ?? '')
		) {
			say('That is not yours to do.', false);
		} else if (reply.reason === 'unanswered') {
			// A server error, a CPU-limit page, the network: nothing the table
			// said. It is still there, so show it as it stands and let them retry.
			await catchUp();
			say("The table didn't answer. Try again.", true);
		} else if (reply.reason === 'rejected') {
			// It used to say the table was no longer taking cards, for any refusal
			// at all — which read as the table having closed.
			say('The table could not do that.', false);
		} else {
			say('This table is no longer taking cards.', false);
		}
	}
</script>

<svelte:head><title>{data.name} — card table</title></svelte:head>

<div
	class="ct ct-page"
	style:--ct-top-h={topHeight ? `${topHeight}px` : null}
	style:--guide-h="{guideHeight}px"
>
	<!--
		One bar for everything about the table as a whole: its name, which mode it
		is in, where the round has got to, and the controls that act on all of it.
		These were four rows (title, mode buttons, guide line, round strip) and
		took the top third of a laptop screen before a card was drawn. On a wide
		screen the bar stays put while the fight scrolls under it.
	-->
	<div
		class="ct-top"
		class:ct-top--guided={table.mode === 'challenge'}
		bind:offsetHeight={topHeight}
	>
		<h1>{data.name}</h1>
		{#if mySeat === null}
			<p class="ct-page__watching">You are watching.</p>
		{/if}

		{#if admitted}
			<div class="modes">
				{#if isGm}
					<!-- Switching is the GM's: leaving a Challenge sweeps every hand on
					     the table, which is not something one player does to everyone. -->
					<button
						type="button"
						class="ct-btn"
						class:ct-btn--on={table.mode === 'decks'}
						aria-pressed={table.mode === 'decks'}
						onclick={leaveChallenge}
					>
						Decks
					</button>
					<button
						type="button"
						class="ct-btn"
						class:ct-btn--on={table.mode === 'challenge'}
						aria-pressed={table.mode === 'challenge'}
						onclick={() => run({ type: 'set-mode', mode: 'challenge' })}>Challenge</button
					>
				{:else}
					<span class="modes__state">{table.mode === 'challenge' ? 'Challenge' : 'Decks'}</span>
				{/if}
			</div>
		{/if}

		{#snippet tableEnd()}
			{#if admitted}
				<div class="ct-top__end">
					<!-- The undo this table has: pick the card up and put it back. Anybody
					     may, which is why nothing here refuses a misplay in the first
					     place. It hides itself when the last move touched a hand that is
					     not yours, since that is the one place reach stops. -->
					{#if reversal}
						<button
							type="button"
							class="ct-btn modes__undo"
							disabled={busy}
							onclick={() => reversal && run(reversal.command)}>{reversal.label}</button
						>
					{/if}
					{#if isGm}
						<!-- Last, and alone on the right: this one throws work away, and it
						     should never sit under a thumb aiming for the undo. Destructive,
						     and therefore *quiet*: it takes its safety from sitting apart
						     from the controls a thumb is aiming for and from asking before it
						     acts, not from shouting. -->
						<button type="button" class="ct-btn ct-btn--quiet modes__reset" onclick={resetTable}
							>Reset the table</button
						>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#if table.mode === 'challenge'}
			<RoundStatus
				{table}
				{seats}
				words={challengePack}
				waiting={seats.filter((s) => s.status === 'pending')}
				{isGm}
				{runs}
				{busy}
				hasHand={seatedId !== null && !!table.zones[`seat:${seatedId}:hand`]}
				bind:guideHeight
				onCommand={run}
				end={tableEnd}
			/>
		{:else}
			{@render tableEnd()}
		{/if}
	</div>

	{#if mySeat === null}
		<form
			method="POST"
			action="?/join"
			use:enhance={() =>
				async ({ update }) => {
					await update();
					await invalidateAll();
				}}
			class="join"
		>
			<label for="seat-name">Your character's name</label>
			<input
				id="seat-name"
				name="name"
				maxlength={MAX_SEAT_NAME_LENGTH}
				required
				autocomplete="off"
			/>
			<p class="join__hint">
				This is shown to everyone at the table. It is the only thing the table stores about you —
				use your character's name, not your own.
			</p>
			{#if form?.message}<p class="join__error">{form.message}</p>{/if}
			<button type="submit" class="ct-btn ct-btn--primary">Ask for a seat</button>
		</form>
	{:else if !admitted}
		<p class="waiting">Waiting for the GM to let you in. You can watch in the meantime.</p>
	{/if}

	{#if mySeat && admitted && table.gmSeat === null}
		<form method="POST" action="?/claimGm" use:enhance class="claim">
			<p>Nobody is running this table.</p>
			<button type="submit" class="ct-btn ct-btn--primary">Take the GM's chair</button>
		</form>
	{/if}

	<p class="notice" class:notice--on={notice !== null} aria-live="polite">
		{notice?.text ?? ''}
	</p>

	<!--
		What just happened, for somebody who cannot see it happen. Polite, so it
		waits for a gap rather than cutting across whatever is being read, and
		off-screen because everyone else can see the table itself. Two regions,
		used in turn — see `sayAloud`.
	-->
	<div class="ct-announcer sr-only">
		<p aria-live="polite" aria-atomic="true">{saidA}</p>
		<p aria-live="polite" aria-atomic="true">{saidB}</p>
	</div>

	{#if table.mode === 'challenge'}
		<ChallengeMode
			{table}
			{seats}
			{faces}
			{challengePack}
			mySeatId={seatedId}
			canAct={admitted}
			{busy}
			onCommand={run}
			token={data.token}
			onPicture={putPicture}
		/>
	{:else}
		<DecksMode
			{table}
			{seats}
			{faces}
			mySeatId={seatedId}
			canAct={admitted}
			{busy}
			onCommand={run}
		/>
	{/if}
</div>

<style>
	.ct-page {
		/* The room *is* the page now (see the shell's `bleed`), so it fills what
		   is left between the header and the footer rather than sitting inside
		   the reading column with white either side of it. */
		min-block-size: 100%;
		padding-block-end: 3rem;
	}
	.ct-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.25rem;
		padding: 0.75rem 1.25rem;
	}
	.ct-top__end {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		/* The far end, away from everything else in the bar. */
		margin-inline-start: auto;
	}
	h1 {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-weight: 400;
		font-size: 1.35rem;
		margin: 0;
		color: inherit;
	}
	/*
	 * Wide: the bar holds the top of the screen, ruled off from the table
	 * below, and the page gives the table the whole height under it.
	 *
	 * Narrow: the bar scrolls away with the page until only its last line is
	 * left, and that line is the guide (RoundStatus puts it last). A whole bar
	 * pinned to a phone would take a third of the screen; the line that says
	 * whose turn it is, and the GM's button to move on, is the part that was
	 * off the screen most of the time in a Challenge some 2,700px tall. Both
	 * heights are measured, and until they are the bar is not pinned at all.
	 */
	@media (min-width: 62rem) {
		.ct-page {
			padding-block-end: 0;
		}
		.ct-top {
			position: sticky;
			inset-block-start: 0;
			z-index: 4;
			background: var(--ct-table-low);
			border-block-end: 1px solid var(--ct-rule-strong);
			min-block-size: 3.75rem;
		}
	}
	@media (max-width: 61.99rem) {
		.ct-top {
			padding: 1rem 1.25rem 0.5rem;
		}
		.ct-top--guided {
			position: sticky;
			inset-block-start: calc(var(--guide-h, 0px) + 1rem - var(--ct-top-h, 200vh));
			z-index: 2;
			background: var(--ct-table);
		}
	}
	.ct-page__watching,
	.waiting {
		color: var(--ct-quiet);
		margin: 0;
	}
	.join,
	.claim {
		margin: 1rem 1.25rem;
		padding: 1rem;
		border: 1px solid var(--ct-rule-strong);
		border-radius: 4px;
		max-inline-size: 26rem;
		display: grid;
		gap: 0.5rem;
	}
	.join label {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-size: 0.85rem;
	}
	.join input {
		background: transparent;
		border: 1px solid var(--ct-rule-strong);
		border-radius: 3px;
		color: inherit;
		font: inherit;
		padding: 0.5rem;
		min-block-size: 2.75rem;
	}
	.join__hint {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ct-quiet);
	}
	.join__error {
		color: var(--ct-mark);
		margin: 0.5rem 1.25rem;
	}
	/*
	 * Pinned to the foot of the screen, over the table. It used to be a line
	 * under the title, which is two or three screens above the hand on a phone:
	 * "someone got there first" was said where nobody playing a card could see
	 * it. Out of the flow, so a passing word still cannot shove the table down
	 * a line and back up again — the surest way to make somebody misclick — and
	 * it takes no clicks itself, so it cannot sit on top of a button.
	 */
	.notice {
		position: fixed;
		/* Above the pinned bar by the hand while it is up; it sets the height. */
		inset-block-end: calc(max(1rem, env(safe-area-inset-bottom)) + var(--ct-bar-h, 0px));
		inset-inline: 1rem;
		z-index: 5;
		inline-size: fit-content;
		max-inline-size: min(34rem, calc(100vw - 2rem));
		margin: 0 auto;
		padding: 0.6rem 0.9rem;
		font-family: 'IM Fell English', Georgia, serif;
		color: var(--ct-mark);
		background: var(--ct-table);
		border: 1px solid var(--ct-rule-strong);
		border-radius: 4px;
		pointer-events: none;
		opacity: 0;
		transition: opacity 200ms ease;
	}
	.notice--on {
		opacity: 1;
	}
	@media (prefers-reduced-motion: reduce) {
		.notice {
			transition: none;
		}
	}
	.join button,
	.claim button {
		justify-self: start;
	}
	.waiting {
		margin: 1rem 1.25rem;
	}
	.modes {
		display: flex;
		gap: 0;
	}
	.modes button {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
	}
	/* Two halves of one switch: the mode you are in is the filled half. */
	.modes button:first-child {
		border-start-end-radius: 0;
		border-end-end-radius: 0;
	}
	.modes button:last-child {
		border-start-start-radius: 0;
		border-end-start-radius: 0;
		margin-inline-start: -1px;
	}
	.modes button[aria-pressed='true'] {
		background: var(--ct-mark);
		color: var(--ct-table);
		border-color: var(--ct-mark);
	}
	.modes__state {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		color: var(--ct-quiet);
		align-self: center;
	}
</style>
