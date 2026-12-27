# Repeat visits and a fair press

1. Reusing the same GitHub, effective X identity, universe and normalized booster reuses the card before paid work. Different identities stay separate. Matching legacy links still work. KV holds cards for 30 days and R2 holds portraits under the same canonical slug.
2. Fresh work reserves quota atomically per environment. Each IP gets 10 attempts per UTC hour and 30 per UTC day, with 300 per UTC day overall. Concurrent duplicates receive 409 and exhausted limits receive 429, both with Retry-After.
3. A failed attempt normally releases its reservation. A crash or late result leaves the paid attempt counted, frees the slug after five minutes and cannot overwrite a retry. Gallery maintenance failure cannot undo a saved card.
