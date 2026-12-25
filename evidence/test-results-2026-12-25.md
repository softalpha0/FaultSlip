# Test results, 25 December 2026

Site tested: https://preview-i72f--faultslip.amplify.app (Amplify `preview`, eu-north-1)

## Live site and live database: 12 of 12 passed

`apps/web/tests/path.test.mjs`

- The mechanic page is closed without the workshop code
- Bad slips and files that are not photos are refused
- The link opens with no login, shows the slip, and opening it is not an answer
- Approve saves the exact warning, price and time, once (four taps at the same moment gave one answer)
- Refusing needs the second tap
- An answer is refused if the slip changed after the page was opened
- A change and an answer at the same moment never both win
- One link cannot answer or show another job
- The database itself refuses to change or delete an answer (update, delete and truncate, run as the table owner)
- The database refuses a made-up answer
- A stranger with the public key cannot read or write anything through the Data API (every table: 401, code 42501)
- Only a hash of the link is stored

Six made-up photos of about 115 KB also uploaded through Amplify's firewall, in 0.6 to 1.1 seconds each.

## Rules: 20 of 20 passed

`packages/core`

## In a desktop browser at phone size, on the local copy

- A 1,773 KB photo became 128 KB before upload
- A price change made the open page's Approve fail, and the page then showed the new price
- Refusing took two taps, and the answer showed on both pages

## Not tested

- A real phone and its camera
- Slow mobile data
- A real WhatsApp link preview (only a request that names itself WhatsApp)
- A signed-in stranger calling the Data API. Sign-up is off; we checked instead that the signed-in role has no rights on
  any table
