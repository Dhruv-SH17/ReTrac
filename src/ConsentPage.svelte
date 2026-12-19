<script lang="ts">
  import { supabase } from './lib/supabase'

  let { email }: { email: string } = $props()
  const id = new URLSearchParams(location.search).get('authorization_id') ?? ''
  let client = $state<{ name: string; host: string } | null>(null)
  let error = $state('')
  let busy = $state(false)

  async function load() {
    if (!id) throw new Error('This link is missing its request. Start again from Claude.')
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id)
    if (error) throw error
    if ('redirect_url' in data) location.assign(data.redirect_url)
    else client = { name: data.client.name, host: new URL(data.redirect_uri).host }
  }
  load().catch((e) => (error = e.message))

  async function decide(allow: boolean) {
    busy = true
    const oauth = supabase.auth.oauth
    // On success the browser is sent back to the app that asked.
    const result = allow ? await oauth.approveAuthorization(id) : await oauth.denyAuthorization(id)
    if (result.error) {
      error = result.error.message
      busy = false
    }
  }
</script>

<main class="centred">
  <h1>Connect to ReTrac</h1>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if client}
    <p><strong>{client.name}</strong> wants to view, create, edit and delete roadmaps in your account ({email}).</p>
    <p class="muted">You will be sent to {client.host}. Only continue if you started this.</p>
    <div class="actions">
      <button onclick={() => decide(false)} disabled={busy}>Cancel</button>
      <button class="primary" onclick={() => decide(true)} disabled={busy}>Allow</button>
    </div>
  {:else}
    <p class="muted">Loading…</p>
  {/if}
</main>
