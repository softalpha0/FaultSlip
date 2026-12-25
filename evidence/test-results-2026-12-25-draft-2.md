# Test results, 25 December 2026, second build

Commit `289e213`, deployment `kd353wkt6u`, https://preview-i72f--faultslip.amplify.app

## Live site and live database: 16 of 16 passed

`apps/web/tests/customer.test.mjs`. The first run hit a 75 second limit after 10 passes; the other 6 ran on their own.
It covers the customer pages, the wording for all seven types of item, the bill, the database locks, the public sample
and its clean-up, and what a stranger can reach.

Old records after the update: 40 jobs, 40 links, 44 slips and 16 answers, all still there.

## Local copy: 29 of 29 passed

The same 16, and 13 in `apps/web/tests/workshop.test.mjs`: login, jobs, drafts, new versions, Not done, sending, and
keeping workshops apart. The 13 were not run on the live site, because they need the workshop code.

## Rules: 29 of 29 passed

`packages/core`

## In a desktop browser at phone size, on the local copy

- "Before you refuse" moved to the middle of the screen and took the focus
- "Part cost" stayed on one line
- An answer from an old page said that it changed nothing
- With the database paused, Try it opened the saved sample after a wait of 10 to 16 seconds
- Login, a generator job, a photo, a price change and a new link all worked

## Not tested

- Creating a staff login on the live site
- A real phone and its camera, WhatsApp opening on a phone, and slow mobile data
- Any real repairer or customer
