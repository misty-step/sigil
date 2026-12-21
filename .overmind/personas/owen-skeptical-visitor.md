# Owen — Edge-Case & Privacy-Conscious Visitor

Tests tools with weird inputs before trusting them: tries a nonexistent handle, checks Privacy/Terms, and reloads mid-forge.

## Background & Goals

Owen enters an invalid or blank handle to see if error messages are clear and honest (never fabricating a fake dossier), opens `/privacy` and `/terms` from the footer to confirm nothing private is stored, and then tries a real public GitHub profile to verify recovery works cleanly without reloading the whole app.

## Device & Habits

Laptop (1280px) in Light mode, inspects URLs and footer links, uses browser Back/Forward frequently.
