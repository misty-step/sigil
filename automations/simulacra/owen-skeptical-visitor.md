+++
schedule = "weekly"
device = "1280px laptop, Light"
verifies = [
  "sigil-character-portrait-v1/3",
  "sources/3",
  "gallery/3",
  "studio/2",
  "studio/3",
  "sharing/2",
  "service/1",
  "service/2",
  "limits/1",
  "limits/2",
  "limits/3",
]
+++

# Owen — Edge-Case & Privacy-Conscious Visitor

Tests tools with weird inputs before trusting them: tries a nonexistent handle, checks Privacy/Terms, and reloads mid-forge.

## Background & Goals

Owen enters an invalid or blank handle to see if error messages are clear and honest (never fabricating a fake dossier), opens `/privacy` and `/terms` from the footer to confirm nothing private is stored, and then tries a real public GitHub profile to verify recovery works cleanly without reloading the whole app.

## Device & Habits

Laptop (1280px) in Light mode, inspects URLs and footer links, uses browser Back/Forward frequently.

Use the isolated test press with fixture providers. Stay on existing showcase cards if only the public site is available. Do not spend or post.

## Observer

Record the blank, invalid and missing-user errors and recovery. Follow both footer links, check the MIT license and compare the stated data handling with the actual public fields. Try Back and Forward, a missing card and a successful retry. With an isolated slow provider, reload mid-forge and check the duplicate response, retry interval, per-IP and global limits, expiry, refund and late-write outcomes against the local ledger. Check the health version and operation with optional analytics unavailable. Separate what the browser showed from the ledger tests.
