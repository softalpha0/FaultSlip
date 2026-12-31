# FaultSlip

For any repair, FaultSlip records what the repairer warned, what the customer chose, and the price they agreed, before the
work starts.

Try it, with no sign-up: https://preview-i72f--faultslip.amplify.app

## Why

A customer came to a workshop to change a camshaft part. The workshop found the real cause, the timing chain, and told
the customer to change it. The customer insisted on the camshaft repair, so the workshop did it. Later the car broke down
on the road, and the customer blamed the workshop. Another engine cost ₦1.2 million, shared between the workshop and the
customer.

The owner of Ogotech Automobile Engineering told us this in December 2026, and agreed to the workshop being named. The
customer is not identified. We don't say FaultSlip would have saved the engine. It would have shown
the customer a clear written warning and kept a record of their choice.

That story comes from a car workshop. We think the same thing happens with phones, laptops, generators and appliances, so
FaultSlip works for any item, but we have no story from those trades yet.

## What it does

1. The repairer signs in, makes a job for any item (car, phone, laptop, generator, AC, appliance or other), and adds each
   fault: a photo, a note, a warning level and a price. They can add a voice message of up to 30 seconds.
2. One tap opens WhatsApp with the private link ready to send, and a message that names the workshop. The link preview
   shows nothing about the customer, the fault or the price.
3. The customer opens it with no login, and can tap to hear the voice message if there is one. For each fault they tap
   **Approve ₦…**, or **Don't fix it** and then **I understand, don't fix it**.
4. The answer is saved with the exact warning, price and time, and is locked.
5. If the price changes, the repairer sends a new version and the customer answers again. The earlier answer stays saved.
6. The final bill holds only approved work. It also lists the warnings the customer refused. The repairer can take work off
   the bill with **Not done**, but can't add to it.

The warning words follow the item: a car is "Not safe to drive", anything else is "Not safe to use".

**Try it** gives each visitor their own sample, which is deleted after about a day. If the database can't be reached, a
saved copy opens instead and says it is only a sample. Its pictures are our own drawings, and its prices are made up.

Not built yet: saved repairs, history and totals.

## How the record is protected

- **The answer matches the page.** Each page carries a fingerprint of what it showed. If the slip has changed since,
  the server refuses the answer and asks the customer to read the new details.
- **The database locks answers.** Triggers block editing, deleting and emptying the answers table. The database, not the
  app, writes the time and the copy of the slip. A slip is locked from the moment it is sent. The one exception: a
  clean-up may delete public samples older than 24 hours, and a real job can never be turned into a sample.
- **Opening is not answering.** Only a button press sends an answer. Link previews change nothing.
- **Strangers get nothing.** The public Data API has no access to any table. The link holds a 256-bit random code; only
  its hash is stored. It opens one job and expires after 90 days.
- **Each workshop sees only its own jobs.** Public sign-up is off. A staff login needs the workshop code once.
- **Photos lose their location.** The phone shrinks the photo to 150 KB or less, and the server strips metadata again.
- **A voice message is an extra, never a replacement.** The photo, note, warning and price are always needed. The message
  is locked and private like the photo, and is part of the fingerprint. A new version never copies the old message,
  because it may say the old price. The server reads the sound itself: AAC or Opus in an MP4 file, 30 seconds and 250 KB
  at most.

Limits to know about:

- Anyone who has the link can answer. FaultSlip records the choice, but it does not prove who tapped, and it is not a
  legal signature.
- Voice recording is tested in Edge on a computer with a pretend microphone, not yet on a real iPhone or Android phone.
  Some browsers record at a higher rate than we ask for. There the timer stops sooner, at about 20 seconds, to stay under
  250 KB.
- Whoever controls the AWS account could remove the database locks.

## Layout

| Path | What it holds |
|---|---|
| `apps/web` | Next.js app and the full path tests |
| `migrations` | The database: tables, locks and access rules |
| `packages/core` | Rules for money, wording, slips, answers, the bill, links, photos and voice messages, with their tests |
| `evidence` | Proof for the hackathon and test results |

## Run it

You need Node.js 24, Docker and AWS CLI 2.43 or later.

```sh
npm install
cp .env.example apps/web/.env.local   # then set WORKSHOP_CODE
aws amplifygen3 local run
```

Open http://localhost:3000/workshop and choose "First time here?" to make a login with your workshop code.

## Tests

```sh
npm test            # the rules
npm run typecheck
```

The full path tests need the app running. They check the answers, the bill, the database locks and what a stranger can
reach. Use a test database: they leave made-up jobs behind.
The voice and forms tests also need Edge or Chrome. The voice test records with a pretend microphone. The forms test
sends each form with JavaScript off and checks that nothing typed reaches the address. The home page test needs only
`SITE` and a browser.

```sh
cd apps/web
SITE=http://localhost:3000 BACKEND_URL=http://localhost:3001 PUBLISHABLE_KEY=hpk_v1.local \
  WORKSHOP_CODE=your-local-code node --test tests/*.test.mjs
```

## Deploy

```sh
aws amplifygen3 var set WORKSHOP_CODE --secret -e preview
aws amplifygen3 deploy
```

A new secret takes effect on the next deploy. Deploy from the top folder, or the database changes are skipped.

## Licence

MIT. The home page uses the Barlow fonts, under the SIL Open Font License (`apps/web/app/fonts/OFL.txt`).
