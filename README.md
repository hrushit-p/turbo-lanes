# Track Titans

A low-poly 3D lane-racing game for the browser, built with Three.js. Pick a car and a circuit, race three rivals over hills and curves, switch lanes to dodge obstacles, and grab coins and power-ups.

Play it at **https://hrushit-p.github.io/turbo-lanes/**

## How it's built

| Part | Where | How it ships |
| --- | --- | --- |
| Game (static files, no build step) | `site/` | GitHub Actions deploys `site/` to GitHub Pages on every push to `main` |
| Accounts, friends, cloud saves, friends leaderboard, Time Trial ghosts | `supabase/migrations/` | Supabase's GitHub integration applies new migrations on merge to `main` |

- `site/game.js` is the game. `site/online.js` talks to Supabase. `site/config.js` holds the public Supabase URL and publishable key.
- `site/three.min.js` (Three.js r149) and `site/supabase.js` (supabase-js 2.120.0 UMD) are vendored so the game has no CDN dependencies.

## Accounts and privacy

Players are kids, so accounts are deliberately minimal:

- Sign-up is a **username and password only**. Supabase needs an email, so one is made up from the username (`<username>@players.turbolanes.invalid`); it never receives mail. That means **"Confirm email" must be off** in Supabase (Authentication → Sign In / Providers → Email).
- No real names or emails are stored. A username is visible only to the player, their accepted friends, and anyone with a pending friend request to or from them. There is no way to list or search players.
- All tables use row-level security. Friend requests, scores and account deletion go through `security definer` functions that only act for the signed-in player.
- Players can delete their account (and all its data) from the Friends screen.
- Guests can play without an account; their progress stays in the browser's localStorage.

## Local testing

Serve `site/` with any static server, e.g. `npx serve site`, then open it in a browser.
