# 0043 Speed checked after every deploy

**Status:** Accepted, 10 December 2026.

## Context

In December the site was made quicker: shop data shared across servers (ADR 0042), searches that update as you type, and staff pages that save and open with fewer round trips. Measured on staging on 10 December, every shop page started arriving in about 40 ms and finished in 0.2 to 0.56 seconds. Nothing stopped a later change from quietly making it slow again.

## Decision

After each deploy, the smoke tests time every page in `e2e/tests/pages.ts`, plus search and the privacy policy, on the deployed site (`e2e/tests/speed.spec.ts`). Each page is asked for once to warm up, then five times, and the middle result counts. The time a tiny file (`robots.txt`) takes is taken off, so where the test runs from doesn't matter. A page fails if its frame takes more than 300 ms to start arriving or the whole page more than 800 ms.

A failed check after a release rolls production back, like any other smoke test.

## Consequences

- A change that slows a shop page shows up on the deploy that caused it.
- Staff pages need a signed-in member of staff, so they aren't timed here; they were measured by hand at 0.2 to 0.6 seconds.
- The limits sit above today's numbers so a slow moment on Vercel doesn't fail a deploy. Lower them as the site gets quicker.
