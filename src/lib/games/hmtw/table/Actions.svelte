<!--
	What this card is for, and which cards would do.

	Both directions of one question. Pick a card and the actions it pays for lift;
	pick an action and the cards that pay for it lift. Neither filters the other —
	everything stays selectable, because a menu that lists only legal choices
	refuses a play exactly as a rule would, and the GM rules on things the book
	never anticipated.

	Hence the last entry, always: something else, with a line to type it in.

	Under the menu, one line says what an action does (phase 31): the action
	under the pointer or the keyboard, or else the one chosen. Not a tooltip,
	because on a touch screen a tap already *chooses* an action and cannot also
	mean "explain" — so choosing is how an iPad reads a rule. "Read the rule"
	appears for the chosen action only, so it stays put while the mouse travels
	down to it across the other buttons. Each button also carries its own
	summary as its accessible description, which is what a screen reader hears
	on focus; the visible line is for eyes and is hidden from assistive tech so
	the same words are not read twice.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { actionsForCard, type Action, type ActionCatalogue } from './actions';
	import type { CardFace, FaceIndex } from './faces';
	import {
		TALENT_PATH_KEY,
		howLabel,
		talentFits,
		type How,
		type Moment,
		type Talent,
		type TalentsByPath
	} from './talent';
	import { onMount, type Snippet } from 'svelte';

	let {
		catalogue,
		faces,
		heldCard = null,
		chosen = $bindable(),
		custom = $bindable(),
		asGm = false,
		onTurn = false,
		hows = [],
		moment = 'turn',
		how = $bindable(),
		talents = {},
		aside
	}: {
		catalogue: ActionCatalogue;
		faces: FaceIndex;
		/** The card picked up, if any. The other direction is the parent's, since
		 * it owns the hand and does the lighting. */
		heldCard?: string | null;
		chosen: Action | null;
		custom: string;
		asGm?: boolean;
		/** It is your turn, when "you can use *any* card to perform *any* action". */
		onTurn?: boolean;
		/** How a talent, or something else, may be played just now. None: no choice. */
		hows?: How[];
		moment?: Moment;
		how?: How;
		/** Chapter 5's talents by path, from the pack. */
		talents?: TalentsByPath;
		/**
		 * What goes with the rule in the column beside the menu: whom the play is
		 * aimed at, and whatever else the step needs. The caller's, since only the
		 * caller knows what step it is.
		 */
		aside?: Snippet;
	} = $props();

	/*
	 * Talents by path (phase 33). The Discord after Session 14: one list of every
	 * talent was too long to scroll every time, so a player picks which path's
	 * to show, none by default, and the choice is remembered on this device.
	 */
	let path = $state('');
	onMount(() => {
		path = localStorage.getItem(TALENT_PATH_KEY) ?? '';
	});
	function choosePath(next: string) {
		path = next;
		if (next) localStorage.setItem(TALENT_PATH_KEY, next);
		else localStorage.removeItem(TALENT_PATH_KEY);
	}
	const shownTalents = $derived<Talent[]>(path ? (talents[path] ?? []) : []);
	const pickedTalent = $derived(shownTalents.find((t) => t.name === custom.trim()) ?? null);
	function pickTalent(talent: Talent) {
		if (pickedTalent?.id === talent.id) {
			custom = '';
			return;
		}
		chosen = null;
		custom = talent.name;
		if (hows.includes(talent.how)) how = talent.how;
	}
	const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

	const talentId = $props.id();

	/**
	 * The actions by suit, then the ones any suit pays for, then the GM's — the
	 * book's own table (ch.7, Take turns). The first live test asked for the menu
	 * "split out by suit or any suit as well as just highlighted".
	 */
	const groups = $derived([
		...Object.entries(catalogue.bySuit).map(([suit, actions]) => ({
			name: suit.charAt(0).toUpperCase() + suit.slice(1),
			glyph: glyphOf(suit),
			suit: true,
			actions
		})),
		{ name: 'Any suit', glyph: undefined, suit: false, actions: catalogue.anySuit },
		...(asGm
			? [{ name: 'The GM’s', glyph: undefined, suit: false, actions: catalogue.gmOnly }]
			: [])
	]);

	/** The suit's own mark, off any card of that suit: the same one the hand shows. */
	function glyphOf(suit: string): string | undefined {
		return Object.values(faces).find((face) => face.suit === suit)?.glyph;
	}

	const held = $derived<CardFace | null>(heldCard ? (faces[heldCard] ?? null) : null);

	/** Everything, in book order, with what the held card pays for marked. */
	const offer = $derived(
		held
			? actionsForCard(catalogue, held, { asGm })
			: { fits: [] as Action[], rest: [] as Action[] }
	);
	const fitsThisCard = (action: Action) => offer.fits.includes(action);

	/** The action under the pointer or the keyboard, if any. Local and fleeting. */
	let preview = $state<Action | Talent | null>(null);
	const explained = $derived<Action | Talent | null>(preview ?? chosen ?? pickedTalent);
	const explainedRule = $derived(chosen?.rule ?? pickedTalent?.rule);
	const explainedName = $derived(chosen?.name ?? pickedTalent?.name);
	const describedBy = (action: Action) => `action-summary-${action.id}`;
</script>

<div class="actions">
	<div class="actions__head">
		<p class="ct-zone-label actions__title">
			{#if held}
				<!-- Majors are named "The Magician"; minors "Ace of Cups". Prefixing
				     "the" unconditionally gave "the The Magician". -->
				What {held.name.startsWith('The ') ? '' : 'the '}{held.name} pays for
			{:else}
				Actions
			{/if}
		</p>
		{#if onTurn}
			<p class="actions__turn">On your turn, any card pays for any action.</p>
		{/if}
	</div>
	<ul class="actions__groups">
		{#each groups as group (group.name)}
			<li class="actions__group" class:actions__group--suit={group.suit}>
				<span class="actions__suit"
					>{#if group.glyph}<span class="ct-glyph" style="--ct-glyph: url({group.glyph})"
						></span>{/if}{group.name}</span
				>
				<ul>
					{#each group.actions as action (action.id)}
						<li>
							<button
								type="button"
								class="ct-btn ct-btn--quiet"
								class:fits={held ? fitsThisCard(action) : false}
								class:chosen={chosen?.id === action.id}
								aria-describedby={action.summary ? describedBy(action) : undefined}
								onclick={() => (chosen = chosen?.id === action.id ? null : action)}
								onpointerenter={() => (preview = action)}
								onpointerleave={() => (preview = null)}
								onfocus={() => (preview = action)}
								onblur={() => (preview = null)}
							>
								{action.name}
							</button>
							{#if action.summary}
								<!-- `hidden`, not visually hidden: a description may point at a hidden
								     element, and this way browse mode does not read all 25 inline. -->
								<span hidden id={describedBy(action)}>{action.summary}</span>
							{/if}
						</li>
					{/each}
				</ul>
			</li>
		{/each}
		{#if Object.keys(talents).length > 0}
			<li class="actions__group actions__group--talents">
				<label class="actions__path">
					Show talents for
					<select class="ct-field" value={path} onchange={(e) => choosePath(e.currentTarget.value)}>
						<option value="">none</option>
						{#each Object.keys(talents) as p (p)}<option value={p}>{capitalise(p)}</option>{/each}
					</select>
				</label>
				{#if shownTalents.length > 0}
					<ul>
						{#each shownTalents as talent (talent.id)}
							<li>
								<button
									type="button"
									class="ct-btn ct-btn--quiet"
									class:fits={held ? talentFits(talent, held.suit) : false}
									class:chosen={pickedTalent?.id === talent.id}
									aria-describedby={`talent-summary-${talent.id}`}
									onclick={() => pickTalent(talent)}
									onpointerenter={() => (preview = talent)}
									onpointerleave={() => (preview = null)}
									onfocus={() => (preview = talent)}
									onblur={() => (preview = null)}
								>
									{talent.name}
								</button>
								<span hidden id={`talent-summary-${talent.id}`}>{talent.summary}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/if}
		<li class="actions__talent">
			<!-- A talent, or anything the table ruled (phase 33): its name, and how
			     the card is played. The table never knows what a talent does; it
			     only needs to know where the card goes. -->
			<label class="actions__else">
				A talent, or something else
				<input
					class="ct-field"
					bind:value={custom}
					placeholder="Doom Eye, Quick!…"
					autocomplete="off"
					oninput={() => (chosen = null)}
				/>
			</label>
			{#if custom.trim() && hows.length > 0}
				<fieldset class="actions__how">
					<legend>How is it played?</legend>
					{#each hows as h (h)}
						<label>
							<input type="radio" name={`how-${talentId}`} value={h} bind:group={how} />
							{howLabel(h, moment)}
						</label>
					{/each}
				</fieldset>
			{/if}
		</li>
	</ul>

	<div class="actions__aside">
		<p class="actions__rule" aria-hidden="true">
			{#if explained?.summary}
				<span class="actions__rule-name">{explained.name}.</span>
				{explained.summary}
			{:else}
				<span class="actions__rule-hint"
					>Point at an action, or choose one, to see what it does.</span
				>
			{/if}
		</p>
		{#if explainedRule}
			<!-- Outside the aria-hidden line: the link is a control and must stay
		     reachable. A new tab, so the table keeps its place mid-fight. -->
			<a
				class="actions__link"
				href={resolve('/[game=game]/reference/[section]', { game: 'hmtw', section: explainedRule })}
				target="_blank"
				rel="noopener"
				>Read the rule: {explainedName}<span class="sr-only"> (opens in a new tab)</span></a
			>
		{/if}

		{@render aside?.()}

		{#if catalogue.free.length > 0}
			<p class="actions__free">
				No card needed: {catalogue.free
					.map((a) => a.name)
					.join(', ')
					.toLowerCase()}.
			</p>
		{/if}
	</div>
</div>

<style>
	.actions {
		min-inline-size: 12rem;
		display: grid;
		gap: 0.5rem 2rem;
	}
	.actions__head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
		align-items: baseline;
	}
	.actions__title {
		margin: 0;
		/* The question being answered, so it is in the ink and not the quiet. */
		color: var(--ct-mark);
		font-size: var(--ct-step-body);
	}
	.actions__aside {
		display: grid;
		gap: 0.5rem;
		align-content: start;
		min-inline-size: 0;
	}
	/*
	 * Wide: the menu on the left, and beside it what the chosen action does and
	 * whom it is aimed at. One glance takes in the question and its answer, and
	 * the menu is a block of four suit columns rather than a list to scroll.
	 */
	@media (min-width: 62rem) {
		.actions {
			grid-template-columns: minmax(0, 1fr) minmax(16rem, 21rem);
			grid-template-rows: auto 1fr;
		}
		.actions__head {
			grid-column: 1 / -1;
			/* Clear of the button that closes the menu, which sits in this row's
			   far corner. */
			min-block-size: 2.25rem;
			padding-inline-end: 12rem;
			align-items: center;
		}
		.actions__groups {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			align-content: start;
		}
		.actions__group:not(.actions__group--suit),
		.actions__talent {
			grid-column: 1 / -1;
		}
		.actions__group--talents,
		.actions__talent {
			display: flex;
			flex-wrap: wrap;
			gap: 0.4rem 1rem;
			align-items: center;
		}
	}
	ul {
		list-style: none;
		margin: 0.35rem 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.actions__groups {
		display: grid;
		gap: 0.5rem;
	}
	.actions__group {
		display: grid;
		gap: 0.15rem;
		align-content: start;
	}
	.actions__group ul {
		margin: 0;
	}
	.actions__suit {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		font-size: 0.8rem;
		color: var(--ct-quiet);
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.actions__turn {
		margin: 0;
		font-size: 0.85rem;
		color: var(--ct-quiet);
	}
	/* The quiet tier, twenty-three times: this is a reference you read, not a
	   panel you drive, and its weight comes off through ink and type rather than
	   through a fainter border — the border is the 3:1 boundary 1.4.11 asks of a
	   control. */
	button {
		padding-inline: 0.6rem;
	}
	/* What the held card pays for. Lifted, not isolated: everything else is
	   still right there and still works. */
	button.fits {
		border-color: var(--ct-mark);
		color: var(--ct-mark);
	}
	button.chosen {
		background: var(--ct-mark);
		/*
		 * The room's colour, not the card's.
		 *
		 * This was `--ct-card`, and in dark mode the mark *is* the card — both
		 * `#e9e7e2` — so a chosen action was bone lettering on a bone fill at
		 * 1:1. Invisible, and shipped.
		 */
		color: var(--ct-table);
		border-color: var(--ct-mark);
	}
	.actions__else {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
		color: var(--ct-quiet);
	}
	.actions__path {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
		color: var(--ct-quiet);
	}
	.actions__talent {
		display: grid;
		gap: 0.35rem;
	}
	.actions__how {
		border: 1px solid var(--ct-rule);
		border-radius: 3px;
		margin: 0;
		padding: 0.35rem 0.6rem 0.5rem;
		display: grid;
		gap: 0.1rem;
		font-size: 0.85rem;
	}
	.actions__how legend {
		color: var(--ct-quiet);
		padding-inline: 0.25rem;
	}
	.actions__how label {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		min-block-size: 2.75rem;
	}
	.actions__else input {
		background: transparent;
		border: 1px solid var(--ct-rule);
		border-radius: 3px;
		color: inherit;
		font: inherit;
		padding: 0.25rem 0.4rem;
		min-block-size: 2.2rem;
		inline-size: 10rem;
	}
	/*
	 * A fixed place, a reserved height: the line changes as the pointer moves,
	 * and a box that grew and shrank with it would jog the hand and the menu
	 * under the cursor — the reflow phase 29 already had to take out once.
	 */
	.actions__rule {
		margin: 0;
		max-inline-size: 40rem;
		min-block-size: 3.2em;
		font-family: 'IM Fell English', Georgia, serif;
		line-height: 1.45;
	}
	.actions__rule-name {
		font-family: 'IM Fell Great Primer SC', Georgia, serif;
		color: var(--ct-mark);
	}
	.actions__rule-hint {
		color: var(--ct-quiet);
		font-size: 0.85rem;
	}
	.actions__link {
		display: inline-flex;
		align-items: center;
		min-block-size: 2.75rem;
		color: var(--ct-mark);
		font-size: var(--ct-step-label);
		/* Underlined: on a monochrome table, ink alone cannot say "link". */
		text-decoration: underline;
	}
	.actions__free {
		margin: 0;
		font-size: 0.78rem;
		color: var(--ct-quiet);
	}
</style>
