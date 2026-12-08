<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Architecture Decisions

- **Server-authoritative game engines**: Keep all multiplayer and solo game rules in separated server-only modules under `src/lib/engines/*.server.ts` (`chess.server.ts`, `ludo.server.ts`, `dune-rush.server.ts`, `solo.server.ts`) so iframe clients never compute scores or outcomes.
- **Iframe `postMessage` boundary**: Standalone HTML games under `public/games/` only render state received from the host and emit player intents or actions back via `window.parent.postMessage`; server functions under `src/lib/*.functions.ts` validate every move, update `rooms`/`moves`/`leaderboard`/`transactions`, and let Realtime broadcast room updates.
- **Protected wallet & roles**: Keep user privileges exclusively in `public.user_roles` checked via `public.has_role`, and block direct client edits to `profiles.balance`, `games_played`, and `wins` via database trigger so only verified server functions mutate them.
- **Atomic room economy**: Commit seats, escrow, moves, bonuses and settlement through service-role-only database RPCs with row locks; server engines supply validated outcomes so retries cannot double-pay.
- **HTML imports**: Reuse supplied board artwork and visual effects, but replace local game state, accounts and bots with the host intent/state bridge so multiplayer remains server-authoritative.
- **Scoped home theme**: Keep the uploaded home theme scoped to the games screen and preserve shared navigation destinations, so profile appearance preferences still work elsewhere.
- **Leaderboard bots**: Store simulated scores separately from real profiles and return an explicit bot marker, so fictitious records never gain account or wallet privileges.
- **Admin onboarding**: Match verified Auth emails against a service-only allowlist and store grants only in user_roles, so signup metadata cannot grant administration.
- **Unlimited games**: Clear room deadlines in a database trigger and never invoke automatic timeout/disconnect settlement, so old clients cannot reintroduce timers.
- **Database rule tests**: Run admin-email trigger tests against the applied SQL in isolated PGlite, so verification and revocation are tested without touching live Auth accounts.
- **Waiting-room matchmaking**: Prioritize existing membership, then fullest compatible public rooms, retry only seat conflicts and keep escrow in atomic RPCs to avoid duplicate stakes.
