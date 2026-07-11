# Campaign Pulse

Campaign Pulse is a browser application built around one core feature:

> **One daily micro-mission with visible shared impact.**

It is designed for advocacy drives, school campaigns, barangay initiatives, volunteer programs, awareness campaigns, and community challenges.

## What works immediately

- Create a campaign
- Define one daily mission
- Join from a shared link
- Submit a short proof/reflection
- Count measurable impact
- Track personal streaks
- View a contributor board and activity feed
- Install as a PWA
- Use offline after the first load
- Store data locally with no account

## Important limitation of local demo mode

Local mode is fully usable, but each browser keeps its own activity. The campaign information can be shared through the invite link, but live totals across different devices require Supabase.

## Turn on real multi-user mode for free

1. Create a Supabase project.
2. Open **SQL Editor** and run `supabase-schema.sql`.
3. In **Authentication → Providers**, enable **Anonymous Sign-ins**.
4. Open `config.js`.
5. Paste your Supabase Project URL and anon/public key.
6. Deploy the files.

Never place a Supabase service-role key in this frontend.

## Deploy on GitHub Pages

1. Create a GitHub repository.
2. Upload every file in this folder to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**.
5. Choose `main` and `/root`, then save.
6. Open the generated GitHub Pages address.

## Core product decision

The application intentionally avoids chat, complex task boards, payments, and too many campaign tools. Its strongest loop is:

**See one action → complete it → prove it → move the shared target → return tomorrow.**

## Files

- `index.html` — application shell
- `styles.css` — responsive interface
- `app.js` — application logic
- `config.js` — optional Supabase credentials
- `supabase-schema.sql` — cloud database and security policies
- `manifest.json` — PWA configuration
- `sw.js` — offline caching
- `icon.svg` — app icon

## Interface design

The interface now uses an original minimalist marketplace-style layout:

- Black and white only
- Compact sticky header
- Clear product-like campaign cards
- Simple bottom navigation
- Tight spacing and small border radii
- No gradients, decorative colors, or oversized effects

It is inspired by the clarity of modern commerce applications without copying any brand assets, logos, or exact layouts.
