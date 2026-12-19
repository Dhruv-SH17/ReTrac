<script lang="ts">
  import type { Session } from '@supabase/supabase-js'
  import { configured, supabase } from './lib/supabase'
  import { go, route } from './lib/router.svelte'
  import HomePage from './HomePage.svelte'
  import RoadmapPage from './RoadmapPage.svelte'
  import ConsentPage from './ConsentPage.svelte'

  const RETURN_KEY = 'retrac:return-to'
  let session = $state.raw<Session | null>(null)
  let ready = $state(false)
  let error = $state('')
  const roadmapId = $derived(route.path.match(/^\/r\/([0-9a-f-]{36})\/?$/i)?.[1])

  supabase.auth.onAuthStateChange((_event, next) => {
    const target = next && sessionStorage.getItem(RETURN_KEY)
    if (target) {
      sessionStorage.removeItem(RETURN_KEY)
      go(target)
    }
    session = next
    ready = true
  })

  async function signIn() {
    // Google always returns to the home page; remember where the user was heading.
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search)
    const result = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })
    if (result.error) error = result.error.message
  }
  async function signOut() {
    const result = await supabase.auth.signOut({ scope: 'local' })
    if (result.error) error = result.error.message
  }
</script>

{#if !configured}
  <main class="centred">
    <h1>ReTrac</h1>
    <p>Supabase isn't set up yet. Copy .env.example to .env and fill in your project's values.</p>
  </main>
{:else if !ready}
  <p class="notice">Loading…</p>
{:else if !session}
  <main class="centred">
    <h1>ReTrac</h1>
    <p>Track your progress along any path you want to work on.</p>
    <button class="primary" onclick={signIn}>Sign in with Google</button>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </main>
{:else if route.path === '/oauth/consent'}
  <ConsentPage email={session.user.email ?? ''} />
{:else if roadmapId}
  {#key roadmapId}<RoadmapPage id={roadmapId} />{/key}
{:else if route.path === '/'}
  <HomePage onsignout={signOut} />
{:else}
  <main class="centred"><h1>Page not found</h1><a href="/">Go to your roadmaps</a></main>
{/if}
