<!--
	The mark somebody is known by: two letters in a ring, beside their name
	wherever it appears. Yours is filled, so your own seat and your own place in
	a zone are the first things the eye lands on.

	Decorative to a screen reader, because the name is always printed next to it
	and reading "As, Ash" would say the same thing twice.
-->
<script lang="ts">
	import { monogram } from './monogram';

	let {
		name,
		mine = false,
		small = false
	}: {
		name: string;
		/** This is the viewer's own. */
		mine?: boolean;
		/** Beside a name in running text, where the full size would crowd it. */
		small?: boolean;
	} = $props();
</script>

<span
	class="ct-avatar"
	class:ct-avatar--mine={mine}
	class:ct-avatar--small={small}
	aria-hidden="true">{monogram(name)}</span
>
