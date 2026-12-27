# Use the press without a browser

1. A caller can discover the OpenAPI 3.1 contract at `/openapi.json` and the agent guide at `/llms.txt` from `/api/health`. The current origin, version, routes, examples and schemas agree with the service.
2. GET and HEAD support discovery, health, `/api/config`, `/api/universes`, `/api/gallery`, `/api/card/:slug`, `/api/portrait/:slug` and `/api/og/:slug.png`. Read routes preserve their content types and HEAD omits the body.
3. POST `/api/forge` accepts JSON up to 16 KiB, including streamed requests. It returns the same card the press uses, with remaining allowance for fresh work. Errors keep meaningful statuses, unknown API routes return 404 and unsupported methods on known routes return 405 with Allow.
