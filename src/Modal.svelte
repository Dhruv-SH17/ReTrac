<script lang="ts">
  import type { Snippet } from 'svelte'
  type Props = { label: string; onclose: () => void; wide?: boolean; children: Snippet }
  let { label, onclose, wide = false, children }: Props = $props()
  const show = (dialog: HTMLDialogElement) => dialog.showModal()
</script>

<dialog use:show class:wide aria-label={label} {onclose}>{@render children()}</dialog>
