<script lang="ts">
  import { imageUrl } from './lib/api'
  let { path }: { path: string } = $props()
</script>

{#await imageUrl(path)}
  <span class="muted">Loading image…</span>
{:then src}
  <img {src} alt="" />
{:catch}
  <span class="muted">Image unavailable</span>
{/await}
