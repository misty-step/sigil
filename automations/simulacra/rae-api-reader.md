+++
schedule = "weekly"
device = "HTTP client, isolated local Worker"
verifies = ["sigil-character-portrait-v1/3", "api/1", "api/2", "api/3", "sharing/3", "service/2", "service/3", "limits/1"]
+++

# Rae builds a README badge

You have a terminal and a link to Sigil’s health check. You want to find the
available genres, recover an existing showcase card, and use its artwork and
social preview in a README without opening the web app. Use local fixtures
for all writes. Don’t publish anything.

## Observer

Follow discovery through the guide and schema. Compare the release, origin,
GET and HEAD responses, media and missing paths. Check the gallery, public
config, universe list, card and social preview against the JSON contract.
Use the isolated Worker to replay a seeded POST, a matching legacy link,
malformed JSON, a streamed oversized request and a wrong method. Check local,
preview and production bindings against the configuration isolation test.
Record status, Allow, media types and discrepancies without storing secrets.
