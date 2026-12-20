# Sigil — Dramatic X + GitHub Character Portrait Generator (`sigil.mistystep.io`)

Build and deploy a real, hilarious, visually stunning viral web micro-app on Cloudflare Workers: enter an X handle and/or GitHub username, choose a genre universe (*Sci-Fi Space Opera*, *Dark High Fantasy*, *Silver-Age Graphic Novel*, *Cyberpunk Noir*), and forge a custom collectible character card with a real AI-synthesized persona and real `Nano Banana 3` portrait artwork.

## Requirements (Zero Fake Templates!)
1. **Real Live Intelligence & Art Pipeline (Cloudflare Worker Backend):**
   - Fetch real public GitHub profile, top repositories, languages, and recent commit activity via `api.github.com` (plus public X bio/posts lookup or clean optional pasted-posts booster when X blocks unauthenticated scrapes — never silently ignore the X handle).
   - Synthesize a razor-sharp, eerily accurate character profile via **`google/gemini-helium`** (OpenRouter): dramatic Epithet & Class, Signature Relic tied to their actual repos/commits, 3 Flavor Stats, a witty Fatal Flaw, Flavor Quote, and bespoke visual art prompt.
   - Generate a **real per-user full-bleed portrait** via **`google/gemini-nano-banana-3`** (OpenRouter / sanctioned image-gen binding) cached in Cloudflare R2/KV by `(github, x, universe)` with strict per-IP rate limiting so it cannot be abused.
   - Pre-seed 4–6 real generated showcase cards on the landing gallery so first-time visitors instantly feel the magic before entering their own handle.
2. **Collectible Card Craft & One-Click Sharing:**
   - Full OS Light/Dark `prefers-color-scheme`, tactile card tilt/micro-motion, crisp Manaburn typography + reserved quiet zones, zero horizontal overflow at `390px`, and **one-click Download PNG Card + Copy Share Link** (with dynamic OG image tags so links unfurl cleanly on X!).
3. **Foundations:**
   - Deploy live to Cloudflare Workers (`sigil.mistystep.io` or Worker preview + custom domain), `/api/health` with version, PostHog + Sentry hooks, plain-English `/privacy` & `/terms`, and MIT `LICENSE`.
