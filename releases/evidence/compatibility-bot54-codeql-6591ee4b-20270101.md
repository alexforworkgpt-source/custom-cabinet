# Bot v5.4.0 Cabinet compatibility and release review, 2027-01-01

- Exact Custom Cabinet source: `6591ee4b5c8a2e3f88d7a430ce91703513d9ff39`, tree `481c9eaa53fbd208e9de20bdc67aed96535148c1`.
- Upstream Bot v5.4.0: `bbcdac1cd47729b848e125e47917fb25e36794bd`; backend contract 1, source and API unchanged.
- Tested Installer: `8c62536a6adddc147d190973ac354193c9af67b5`, published as `installer-v2027.01.01`, exact standalone archive SHA-256 `872efadbbe6e059fcf3923bbaab215855eb7c55394a83150ea644eef8de12cf4`.
- Previous accepted Cabinet source `e3505526963426c2ea2666828f36bb47fed66270` is the parent. Its [private live coverage and previous-to-candidate transition evidence](https://github.com/alexforworkgpt-source/installer/blob/5f2c8cdeda2bfc5392120dcd219f04079d1f9534/releases/evidence/cabinet-bot54-live-20270101.md) remains scoped to that exact earlier artifact.

## Security findings and behavior

The owner required automatic and manual launch of known and unknown VPN clients to remain available. The changes validate the parsed URI scheme, reject malformed links and common unsafe web/browser/system protocol targets, and forward the original valid VPN link bytes including literal plus signs and percent escapes. Android iframe navigation and iOS top-level navigation and existing configured HTTP(S) links continue to operate through their existing routes.

The [new PR CodeQL check](https://github.com/alexforworkgpt-source/custom-cabinet/runs/164513056699) passed following the following individually reviewed dispositions. The prior 19 new alerts were reduced by three code fixes in the currency hostname test and redundant purchase button condition. On the exact source's remaining 16 new alerts:

| Alerts | Disposition | Evidence |
| --- | --- | --- |
| #14, #15, #39, #40 | False positive, XSS | Static Mini App query reaches all href/location/iframe sinks only after explicit ASCII scheme validation, parsed protocol equality and rejection of script, document, web, browser and system schemes. No HTML insertion. |
| #17, #18, #19, #20 | False positive, XSS | Exact SARIF data flow originates in the SPA DeepLinkRedirect query and must pass its existing known-VPN scheme check, then the parsed URI guard in openAppScheme. |
| #9, #10, #11, #12 | False positive, web URL redirect | The same reported SPA query cannot reach the separately configured HTTP(S) URL branch or an unknown application scheme. |
| #6, #7, #37, #38 | Intentional behavior, GitHub disposition `won't fix` | The static Mini App deliberately supports third-party VPN protocols selected via the URL. The parsed URI guard blocks direct web and dangerous protocol destinations. A custom scheme can invoke a non-VPN OS handler; the owner required continued generic protocol dispatch, and that external-handler risk remains explicit. |

All 16 dispositions were read back individually on PR #64. The CodeQL suite, severity thresholds and repository settings were preserved; previously existing alerts outside this release delta were not included in this triage. The PR merge tree differs from the exact selected source only by two historical release record files, with all affected source files identical. The [exact source CodeQL analysis](https://github.com/alexforworkgpt-source/custom-cabinet/actions/runs/53126290117) and [exact source CI](https://github.com/alexforworkgpt-source/custom-cabinet/actions/runs/53126290176) are bound to the selected source SHA.

## Local verification and independent compiled artifact

- Node 24.15.0, complete TypeScript application and node configuration checks and production Vite build: PASS.
- Vitest: 2387 unique tests passed, including 42 focused on the changed paths. The initial full run had two five-second timeouts in unchanged Referral/load-state suites; both files passed their isolated repeat (61 tests), using the original timeouts.
- Independently built with Linux amd64 pinned Node and Nginx images and `--no-cache`, Bot SHA as above, default release build arguments. Canonical compiled archive SHA-256 `582cd8377a3bd92cad9edaa129bc93e39acc99d9620052f7ac01e062a52c2b55`.
- The compiled redirect guard rejected 11,506 variations of blocked protocols and accepted eight representative valid VPN URI examples in a parser-only matrix.
- Chromium on the compiled artifact, five existing viewport configurations: 248 unique passing scenarios; 5 configured skips. Includes original and generic app auto-launch on Android/iOS emulation, manual fallback, malformed and scripted links, literal payloads, configured QR and purchase access. Two initial 30-second navigation timeouts in desktop owner-purchase tests passed the unchanged single-worker repeat. The test harness used synthetic mocks and did not execute real purchase or VPN connections.
- The exact public Cabinet publication workflow and public Release Bundle byte comparison, public smoke on the assigned disposable Ubuntu 24.04 amd64 host, and cleanup remain required before stable promotion.

## Explicit scope limits

The previous owner-accepted classic auto-purchase manual confirmation, physical Telegram/device coverage, actual VPN/QR, active subscription states, external Panel and merchant/recurring scenarios, and full live R9 administrator/staff operations remain OPEN or BLOCKED at their original scope. The generic external protocol dispatch can invoke registered handlers beyond Cabinet's control. Browser emulation proves the navigation request, not the physical native client's launch. BSCHEKER and Simple/Lite Mode remain excluded. Production and `latest` are separate operations and remain outside the release authorization.
