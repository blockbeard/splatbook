<!--
	The creatures in one enemy group: where each stands, how hurt it is, and
	whether it is still up.

	A group of one — the King of Swords — shows its creature openly, because that
	creature *is* the group and its Health is the thing everyone is watching. A
	larger group folds to one line ("Zombie · 3 of 4 up · Arena 2, Pillar 1") and
	opens to edit. Eight skeletons with a drop-down and four buttons each would
	otherwise bury the round under bookkeeping, which is the inversion phase 29
	spent a batch of design commits undoing.

	Adding, removing, naming and placing creatures are the GM's. A name
	("Red Cloak") keeps the letter beside it, so "Red Cloak (A)" is still the
	Zombie A anyone was talking about. Health, Defense and
	Down are anyone's while the GM shows enemy Health, and the GM's alone while
	it is hidden. There is no splitting: a group shares one initiative wherever
	its creatures stand. Health and Defense changes say what they change *from*,
	so two people pressing the same button at once cannot apply one hit twice.
-->
<script lang="ts">
	import type { ProjectedTable } from '$lib/card-table/client-types';
	import { MAX_CREATURE_NAME, creatureLabel } from '../engine/creatures';
	import ZonePicker from './ZonePicker.svelte';

	type Group = ProjectedTable['opponents'][number];

	let {
		group,
		table,
		isGm = false,
		canAct = false,
		busy = false,
		onCommand
	}: {
		group: Group;
		table: ProjectedTable;
		isGm?: boolean;
		canAct?: boolean;
		busy?: boolean;
		onCommand: (command: unknown) => void;
	} = $props();

	let addMore = $state(1);
	/**
	 * A small group is open to begin with: four creatures fit across the
	 * enemies' line, and their Health is what the table is watching. A horde
	 * starts folded, as it always has. After that it is whoever is looking's to
	 * open and shut.
	 */
	// svelte-ignore state_referenced_locally
	let unfolded = $state(group.creatures.length <= 4);

	const disabled = $derived(!canAct || busy);
	const label = (id: string) => creatureLabel(table.opponents, id) ?? group.name;
	const zoneName = (id: string | null | undefined) =>
		table.scene.zones.find((z) => z.id === id)?.name ?? null;

	/** "Arena 2, Pillar 1" — where the creatures still up are standing. */
	const whereSummary = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const c of group.creatures) {
			if (c.down) continue;
			const name = zoneName(table.scene.at[c.id]) ?? 'not placed';
			counts[name] = (counts[name] ?? 0) + 1;
		}
		return Object.entries(counts)
			.map(([name, n]) => `${name} ${n}`)
			.join(', ');
	});

	/** What each name field holds, by creature, until it is sent. */
	let naming = $state<Record<string, string>>({});

	function sendName(creature: Group['creatures'][number], e: SubmitEvent) {
		e.preventDefault();
		const name = (naming[creature.id] ?? creature.name ?? '').trim();
		if (name === (creature.name ?? '')) return;
		onCommand({ type: 'name-creature', creature: creature.id, name });
		const form = e.currentTarget as HTMLFormElement;
		form.closest('details')?.removeAttribute('open');
	}

	function step(
		creature: string,
		pool: number,
		stat: 'health' | 'defense',
		from: number,
		by: number
	) {
		onCommand({ type: 'set-hd', creature, pool, stat, from, to: from + by });
	}
</script>

{#snippet creatureRow(creature: Group['creatures'][number])}
	{@const name = label(creature.id)}
	<li class="cr" class:cr--down={creature.down}>
		<div class="cr__head">
			<!-- A group of one is named by the heading above it; saying "King of
			     Swords" twice was the first thing a screenshot showed. -->
			{#if group.creatures.length > 1}
				<span class="cr__name"
					>{name}{#if creature.down}<span class="sr-only">, down</span>{/if}</span
				>
			{:else if creature.down}
				<span class="cr__name">Down</span>
			{/if}
			<ZonePicker
				who={creature.id}
				label={name}
				zones={table.scene.zones}
				at={table.scene.at[creature.id]}
				disabled={disabled || !isGm}
				{onCommand}
			/>
		</div>
		{#each creature.pools as pool, i (i)}
			<div class="cr__pool">
				{#if pool.name}<span class="cr__pool-name">{pool.name}</span>{/if}
				{#each [['health', 'Health', pool.health, pool.healthMax], ['defense', 'Defense', pool.defense, pool.defenseMax]] as const as [stat, word, value, max] (stat)}
					{#if max > 0 || stat === 'health'}
						<span class="cr__stat">
							<span class="cr__stat-word">{word}</span>
							<strong>{value}</strong><span class="cr__max">/{max}</span>
							<button
								type="button"
								class="ct-btn cr__step"
								aria-label={`${name}: ${word} down one`}
								disabled={disabled || value <= 0}
								onclick={() => step(creature.id, i, stat, value, -1)}>−</button
							>
							<button
								type="button"
								class="ct-btn cr__step"
								aria-label={`${name}: ${word} up one`}
								disabled={disabled || value >= max}
								onclick={() => step(creature.id, i, stat, value, 1)}>+</button
							>
						</span>
					{/if}
				{/each}
			</div>
		{/each}
		<div class="cr__actions">
			<button
				type="button"
				class="ct-btn ct-btn--quiet"
				disabled={disabled || (table.enemyHealth === 'hidden' && !isGm)}
				onclick={() => onCommand({ type: 'set-down', creature: creature.id, down: !creature.down })}
				>{creature.down ? 'Back up' : 'Down'}</button
			>
			{#if isGm && group.creatures.length > 1}
				<details class="cr__rename">
					<summary class="ct-btn ct-btn--quiet"
						>{creature.name ? 'Rename' : 'Name'}<span class="sr-only"> {name}</span></summary
					>
					<form onsubmit={(e) => sendName(creature, e)}>
						<label>
							<span class="sr-only">A name for {name}</span>
							<input
								type="text"
								class="ct-field"
								maxlength={MAX_CREATURE_NAME}
								placeholder="Red Cloak"
								value={naming[creature.id] ?? creature.name ?? ''}
								oninput={(e) => (naming[creature.id] = e.currentTarget.value)}
							/>
						</label>
						<button type="submit" class="ct-btn" {disabled}>Save</button>
						{#if creature.name}
							<button
								type="button"
								class="ct-btn ct-btn--quiet"
								{disabled}
								onclick={(e) => {
									onCommand({ type: 'name-creature', creature: creature.id, name: '' });
									naming[creature.id] = '';
									e.currentTarget.closest('details')?.removeAttribute('open');
								}}>Clear the name</button
							>
						{/if}
					</form>
				</details>
				<button
					type="button"
					class="ct-btn ct-btn--quiet"
					aria-label={`Take ${name} off the table`}
					{disabled}
					onclick={() => {
						if (
							confirm(
								`Take ${name} off the table? This is for one added by mistake; for one that died, use Down.`
							)
						)
							onCommand({ type: 'remove-creature', creature: creature.id });
					}}>Remove</button
				>
			{/if}
		</div>
	</li>
{/snippet}

{#snippet groupControls()}
	{#if isGm}
		<div class="crs__gm">
			<form
				class="crs__more"
				onsubmit={(e) => (
					e.preventDefault(),
					onCommand({ type: 'add-creatures', id: group.id, count: addMore })
				)}
			>
				<label>
					Add
					<input
						type="number"
						min="1"
						max="52"
						class="ct-field ct-field--number"
						bind:value={addMore}
					/>
					more
				</label>
				<button type="submit" class="ct-btn" {disabled}>Add</button>
			</form>
		</div>
	{/if}
{/snippet}

{#if group.creatures.length === 1}
	<ul class="crs crs--one">
		{@render creatureRow(group.creatures[0])}
	</ul>
	{@render groupControls()}
{:else}
	<details class="crs__fold" bind:open={unfolded}>
		<summary>
			<span>{group.count} of {group.creatures.length} up</span>
			{#if table.scene.zones.length > 0 && whereSummary}<span class="crs__where"
					>· {whereSummary}</span
				>{/if}
		</summary>
		<ul class="crs">
			{#each group.creatures as creature (creature.id)}
				{@render creatureRow(creature)}
			{/each}
		</ul>
		{@render groupControls()}
	</details>
{/if}

<style>
	.crs {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
		display: grid;
		/* Across, then down: a group of three is one line, not a column. */
		grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
		gap: 0.6rem 1.25rem;
		align-items: start;
	}
	.crs--one {
		margin: 0 0 0.5rem;
	}
	.crs__fold > summary {
		cursor: pointer;
		min-block-size: 2.75rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		align-items: center;
		color: var(--ct-mark);
		font-size: var(--ct-step-label);
	}
	.crs__where {
		color: var(--ct-quiet);
	}
	.cr {
		display: grid;
		gap: 0.3rem;
		border-block-start: 1px solid var(--ct-rule);
		padding-block-start: 0.4rem;
	}
	.cr__head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.cr__name {
		font-family: 'IM Fell English', Georgia, serif;
		min-inline-size: 5rem;
	}
	/* Down is crossed out, not hidden — and said, for anyone not looking. */
	.cr--down .cr__name {
		text-decoration: line-through;
		color: var(--ct-quiet);
	}
	.cr__pool {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		align-items: center;
	}
	.cr__pool-name {
		color: var(--ct-quiet);
		font-size: var(--ct-step-label);
	}
	.cr__stat {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.cr__stat-word {
		color: var(--ct-quiet);
		font-size: var(--ct-step-label);
	}
	.cr__stat strong {
		font-weight: 400;
		font-size: 1.1rem;
		color: var(--ct-mark);
		min-inline-size: 1.2em;
		text-align: end;
	}
	.cr__max {
		color: var(--ct-quiet);
		font-size: var(--ct-step-label);
	}
	.cr__step {
		min-inline-size: 2.75rem;
		padding-inline: 0;
	}
	.cr__rename > summary {
		list-style: none;
		cursor: pointer;
	}
	.cr__rename > summary::-webkit-details-marker {
		display: none;
	}
	.cr__rename[open] {
		flex-basis: 100%;
	}
	.cr__rename form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
		margin-block-start: 0.4rem;
	}
	.cr__actions,
	.crs__gm,
	.crs__more {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.crs__gm {
		margin-block-start: 0.6rem;
	}
	label {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.9rem;
	}
</style>
