<script lang="ts">
  import { unfold } from './lib/motion'

  let { color = $bindable() }: { color: string | null } = $props()

  const COLORS = [
    ['Sand', '#d6b66a'],
    ['Clay', '#d9966b'],
    ['Rose', '#d58aa8'],
    ['Lavender', '#a995d6'],
    ['Blue', '#86a8cf'],
    ['Teal', '#6fb8b5'],
    ['Green', '#8dba7f'],
    ['Stone', '#a8a29a'],
  ]
  const custom = $derived(color !== null && !COLORS.some(([, value]) => value === color))
</script>

<div class="picker" transition:unfold role="group" aria-label="Color">
  <button
    type="button"
    class="swatch none"
    title="Default"
    aria-label="Default color"
    aria-pressed={color === null}
    onclick={() => (color = null)}
  ></button>
  {#each COLORS as [name, value] (value)}
    <button
      type="button"
      class="swatch"
      style:background={value}
      title={name}
      aria-label={name}
      aria-pressed={color === value}
      onclick={() => (color = value)}
    ></button>
  {/each}
  <input
    type="color"
    class="swatch"
    class:custom
    title="Custom"
    aria-label="Custom color"
    value={color ?? '#86a8cf'}
    oninput={(e) => (color = e.currentTarget.value)}
  />
</div>
