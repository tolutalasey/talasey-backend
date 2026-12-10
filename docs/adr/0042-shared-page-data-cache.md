# 0042 Shop data cached where every server can see it

**Status:** Accepted, 10 December 2026.

## Context

On 10 December the shop's category, product and search pages took 0.8 to 0.9 seconds before their first byte, even though their data loaders were cached. The loaders used `'use cache'`, which keeps entries in the memory of one server. On Vercel each request can land on a fresh server with empty memory, so most requests asked the API again.

## Decision

The site's data loaders use `'use cache: remote'`. On Vercel this stores entries in the shared runtime cache, so one server's answer serves every other server. Tags and cache lives work as before, so saving in admin still clears the right entries. Run locally or in the tests, with no remote store set up, it falls back to memory.

## Consequences

- A cache lookup is a short network call instead of a memory read, much quicker than asking the API.
- Entries belong to a build, so the first visits after a deploy fill the cache again.
- Pages that render per request (ADR 0020) still render on the server each time; only their data comes from the cache.
