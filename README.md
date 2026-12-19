# ReTrac

A lightweight web app for tracking your progress along any skill or path, laid out as a roadmap.

![A roadmap for learning web development, with branches on both sides of the main path](docs/images/roadmap.png)

See [DEMO.md](DEMO.md) for a full tour.

## Features

- Multiple roadmaps, each with a main path of checklist items joined by a dotted line
- Branches off any item, with their own titles, descriptions, items and further branches
- Branches collapse when you click their heading, to keep big roadmaps easy to read
- Descriptions, images and target dates on items, with overdue items shown in red
- A list of the branches off the main path, to jump straight to any of them
- Accent colors on items and branches, from eight presets or your own. Everything below takes the same color
- Edit mode for adding, changing and dragging items. With it off, you can only tick items, expand them, collapse branches and view images
- An MCP server, so Claude can create and manage roadmaps in your account

## Tech stack

- Svelte, Vite and TypeScript
- Supabase for the database, image storage and Google sign-in
- Netlify for hosting, the MCP server and a daily keep-alive query

## Run it locally

You need a recent version of Node.js, a [Supabase](https://supabase.com) project and a Google OAuth client.

1. Install the dependencies:

   ```
   npm install
   ```

2. Run each file in `supabase/migrations` in the Supabase SQL editor, in order.
3. In Google Cloud, create an OAuth client of type **Web application**. Add `http://localhost:5173` as a JavaScript origin, and the callback URL from Supabase's Google provider page as a redirect URI.
4. In Supabase, turn on the Google provider with that client's ID and secret.
5. In Supabase, under **Authentication > URL Configuration**, set the Site URL to `http://localhost:5173` and add it to the redirect URLs.
6. Copy `.env.example` to `.env` and fill in your values:

   | Variable | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Your project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Your publishable key. Never use the secret key, because this value is included in the public site |

7. Start the app and open `http://localhost:5173`:

   ```
   npm run dev
   ```

`npm run dev` doesn't run the Netlify functions, so the MCP server isn't available at that address.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run check` | Checks types |
| `npm run build` | Builds the site into `dist` |
| `npm run preview` | Serves the built site locally |

## Deploy to Netlify

1. Import the GitHub repository into Netlify. The build settings come from `netlify.toml`.
2. Add both `VITE_` variables in Netlify before the first deploy.
3. In Supabase, change the Site URL to your Netlify address and add that address to the redirect URLs. Keep the localhost one for development.

The free Supabase plan pauses projects after a week of inactivity. `netlify/functions/keepalive.ts` queries the database once a day to help prevent that.

The site must be public. If Netlify's own login protection is on, visitors and Claude can't reach it.

## Connect Claude

This needs the deployed site.

Set up once, as the site owner:

1. In Supabase, turn on the OAuth server and set its authorization path to `/oauth/consent`. Leave dynamic client registration off, so strangers can't register apps that pose as Claude.
2. Under **Authentication > OAuth Apps**, add a public client named `Claude` with these redirect URLs:

   ```
   https://claude.ai/api/mcp/auth_callback
   https://claude.com/api/mcp/auth_callback
   ```

3. Copy its client ID and share it with anyone who wants to connect. A public client has no secret, so the ID is safe to share.

Then, for each person connecting:

1. In Claude, add a custom connector with the URL `https://YOUR-SITE/mcp`, and enter the client ID under **Advanced settings**.
2. Sign in to ReTrac and choose **Allow**.

You can then ask Claude for things like "make me a roadmap for learning guitar". Claude can also edit and delete roadmaps when you ask, but it can't add images.

## Limits

These keep the free plans usable for everyone:

| Limit | Per user |
|---|---|
| Adds and edits | 120 a minute |
| Roadmaps | 20 |
| Branches | 300, counting each roadmap's main path |
| Items | 1,000 |
| Images | 50, up to 2 MB each after compression, and 20 per item |

The database enforces these, so they apply to the app and to Claude. To change them, edit the numbers in `supabase/migrations/0002_limits.sql` before running it. The MCP server also accepts at most 120 requests a minute from one IP address.

## Project structure

| Path | Contents |
|---|---|
| `src/` | The web app |
| `src/lib/` | Data access, roadmap state, dragging and image compression |
| `netlify/functions/` | The MCP server and the daily keep-alive |
| `supabase/migrations/` | Database schema, security rules and limits |
| `docs/images/` | Screenshots for the demo |

## Privacy

Roadmaps and images are private to the account that created them, enforced by row-level security in the database. Claude connects as the signed-in user, so the same rules apply to it.
