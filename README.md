# FaultSlip

FaultSlip records what the mechanic warned, what the customer chose, and the price they agreed, before the work starts.

## Why

A customer came to a workshop to change a camshaft part. The workshop found the real cause, the timing chain, and told
the customer to change it. The customer insisted on the camshaft repair, so the workshop did it. Later the car broke down
on the road, and the customer blamed the workshop. Another engine cost ₦1.2 million, shared between the workshop and the
customer.

The workshop owner told us this in December 2026. We don't say FaultSlip would have saved the engine. It would have shown
the customer a clear written warning and kept a record of their choice.

## What works now

This is the first part only: one path, from photo to answer.

1. The mechanic takes a photo, writes a note, picks a warning level and enters a price.
2. FaultSlip makes a private link for the customer.
3. The customer opens it with no login and taps **Approve ₦…**, or **Don't fix it** and then **I understand, don't fix it**.
4. The answer is saved with the exact warning, price and time.

Not built yet: workshop accounts, voice notes, the final bill, a sample car and design polish. For now, one workshop code
opens the mechanic's page.

## How the record is protected

- **The answer matches the page.** Each page carries a fingerprint of what it showed. If the slip has changed since,
  the server refuses the answer and asks the customer to read the new details.
- **The database locks answers.** Triggers block editing, deleting and emptying the answers table. The database, not the
  app, writes the time and the copy of the slip. An answered slip is locked too.
- **Opening is not answering.** Only a button press sends an answer. Link previews change nothing.
- **Strangers get nothing.** The public Data API has no access to any table. The link holds a 256-bit random code; only
  its hash is stored. It opens one job and expires after 30 days.
- **Photos lose their location.** The phone shrinks the photo to 150 KB or less, and the server strips metadata again.

Limits to know about:

- Anyone who has the link can answer. FaultSlip records the choice, but it does not prove who tapped, and it is not a
  legal signature.
- Whoever controls the AWS account could remove the database locks.

## Layout

| Path | What it holds |
|---|---|
| `apps/web` | Next.js app, `amplify.jsonc`, database `migrations/`, full path test |
| `packages/core` | Rules for money, slips, answers, links and photos, with their tests |
| `evidence` | Proof for the hackathon and test results |

## Run it

You need Node.js 24, Docker and AWS CLI 2.43 or later.

```sh
npm install
cp .env.example apps/web/.env.local   # then set WORKSHOP_CODE
cd apps/web
aws amplifygen3 local run
```

Open http://localhost:3000/workshop.

## Tests

```sh
npm test            # the rules
npm run typecheck
```

The full path test needs the app running. It checks the answers, the database locks and what a stranger can reach:

```sh
cd apps/web
SITE=http://localhost:3000 BACKEND_URL=http://localhost:3001 PUBLISHABLE_KEY=hpk_v1.local \
  WORKSHOP_CODE=your-local-code node --test tests/path.test.mjs
```

## Deploy

```sh
aws amplifygen3 deploy --filter apps/web                    # from the repo root
cd apps/web && aws amplifygen3 var set WORKSHOP_CODE --secret -e preview
```

A new secret takes effect on the next deploy.

## Licence

MIT
