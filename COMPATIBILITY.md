# Compatibility Matrix

This document records verified source compatibility for each Custom Cabinet
baseline and Release Bundle. Tags and commit SHAs are immutable technical
identifiers, not public branding.

## Local v1.84.0 adaptation — 2027-01-01

| Identity | Local verification target |
| --- | --- |
| Published Custom Cabinet reference | `cabinet-v2026.12.17` / `0347d6b49118c886c438e3db378fc7cf6e1ef0ff` |
| Receiving Custom Cabinet HEAD | `4914bd39cc5411ad3c6d2564a38dd8878ddb1dd1` with preserved local changes |
| Upstream Cabinet | `v1.84.0` / `2bc58a8f1f8ede607efbecb7352cdfa38922c896` |
| Upstream Bot contract | `v5.4.0` / `bbcdac1cd47729b848e125e47917fb25e36794bd` |
| Tested source manifest | `439e4a6b3b91609674834fd9e08e4b9dbf7da4cd9681ebe353ac2995a9ca815e` |
| Tested compiled artifact | `159f2ee3dea16a3643bd9b71fc84ffe9130b277e9bb2a04249c77c3271b7e12b` (357 files) |
| Separate accepted R1–R8 artifact | `359902b1d09ab693f08c629a1c3fd7caf8b7e2b76cf84f8569dcddd12d4a61a9` |
| Release Bundle | Not scheduled |

The local gate passed with Node 24.15.0, npm 11.6.2, Playwright 1.63.0,
the existing package lock, and the exact Bot SHA in the compile-time settings.
The same-origin API path was `/api`; application branding was `Cabinet`
with logo `V` and an empty Telegram bot username.

| Verification | Result |
| --- | --- |
| Source check and type-check/build | PASS |
| Vitest | 2378 passed, one pre-existing timeout passed on focused repeat |
| Local release fixture tests | 16 passed |
| Chromium on the compiled artifact | 4093 passed, 42 planned skips; 26 initial failures resolved by repeat |
| R9 focused browser tests | 170 passed after two navigation-timeout repeats, plus 20 cases in the corrected test model |
| Visual acceptance | 5040 exact-artifact comparisons with C and the accepted R1–R8 checkpoint, plus 254 R9 frames |
| Standards and specification review | PASS after regression fixes and test-only model recheck |
| Snow, Lite Mode, BSCHEKER and DPI guard checks | PASS |

The 26-case browser repeat used byte-identical compiled output. One browser
test fixture was corrected to return the accepted rules state after the
successful operation; application source bytes were unchanged for that
correction. The R9 feature is gated by the v5.4.0 contract and user-visible
availability, and administrative actions retain their individual permissions.

The checks covered mocked Cabinet API responses and a Telegram Mini App
emulation. Physical Telegram, actual Bot connectivity, financial operations,
Installer lifecycle, publication and production deployment remain unverified
for this local candidate. See [ADR 0008](docs/adr/0008-adapt-upstream-v1.84.0-bot-v5.4.0.md).

## Installer database upgrade and restore preflight — 2026-11-21

The comparison starts at `bundle-v2026.11.09`, with Upstream Bot `v5.2.0`
(`0fb7453a1f606c51e4ad92fa155436eb06e04081`) and schema `0140`.
The test target is Upstream Bot `v5.3.0`
(`64beb370e6d69b23d3b651f91033f3b72e9e1f56`). Both official Bot image labels
matched their Git SHAs. Local PostgreSQL 18.6 and Redis used the image
digests specified in the previous Bundle. No host ports were published.
[Previous Bundle](https://github.com/alexforworkgpt-source/installer/releases/tag/bundle-v2026.11.09)

Installer source was read from `30cc0f3ced7c10d223d0be2fe70c515ab9b2c691`,
Git tree `e116fea7b64c3a5e652ae13a00b3dbf484cf4e1f`. The public Installer
archive had SHA-256
`aef117aa364e62933a3e0bb926c5811c5922e1af6871bf4dc213ebd35da2cd2d`.
Its seven shell files used by the test matched the immutable source tree.

| Local check | Result |
| --- | --- |
| Installer contract tests on Ubuntu 24.04 | The checked-in dump verification, Protected Update adapter and Protected Update recovery harnesses passed. |
| Upgrade with data | The official previous image initialized the fixture at `0140`. The candidate image ran `0140 → 0141 → 0142 → 0143`, created all four expected tables, and preserved the recorded fields of both synthetic accounts and their subscriptions. |
| Backup and rollback | Installer's `create_verified_update_dump` created a mode-600 dump and restored it into a verification database. Its restore stage rejected an incorrect expected checksum while the candidate schema and test marker remained intact. With the correct checksum it restored `0140`, the original account and subscription fingerprint, and removed the four candidate tables and the test marker. |
| Initialization after recovery | The previous image ran its database initialization after restore. The candidate then upgraded the same database again, passed another initialization at `0143`, and independently initialized a fresh database at `0143`. |

The local database harness loaded the exact Installer dump and restore
functions and bridged their Compose command to the PostgreSQL clients in
the isolated container. The first run stopped at the harness's BusyBox
`realpath`, which lacks GNU `-m`. The successful run supplied GNU
coreutils in the disposable harness. PostgreSQL, Redis and Bot containers
and the test network were removed after verification.

This record covers the database portion of the transition with synthetic
data and the three local Installer contract tests. Full Installer lifecycle,
the complete Protected Update flow including runtime, proxy and recovery,
and installation of a new public Release Bundle still require the designated
Ubuntu 24.04 test host and the applicable release authorization. Evidence
for handling writes made after a production cutover is outside this run.

## Reproducible local Release Bundle build — 2026-11-20

The isolated source snapshot has Git tree
`3714cf0ec245d47b638c9e5d0ef5f77a348d7ef2` over Custom Cabinet
`392a7aff25f58e00e78a1df888220e5f1731cce1`. This record was added
after the snapshot. The actual index and HEAD were preserved. The owner's
modified and untracked paths had zero overlap with the 70 candidate paths
at the time of the check.

The local build used the Dockerfile and lockfile from the snapshot, Installer
`30cc0f3ced7c10d223d0be2fe70c515ab9b2c691` packaging scripts, and the
Node and Nginx digests from the published Bundle's provenance. It targeted
Linux/amd64 and Bot `64beb370e6d69b23d3b651f91033f3b72e9e1f56` with the
standard Release Bundle build arguments. The release workflow verifies an
immutable commit. The local preflight starts from an exported Git tree.
[Previous Bundle provenance](https://github.com/alexforworkgpt-source/installer/releases/download/bundle-v2026.11.09/release-provenance.json)

| Check | Local result |
| --- | --- |
| Independent Docker builds | Both `--no-cache` runs executed `npm ci` and Vite. All 291 extracted files, including Nginx's `50x.html`, matched byte for byte. The SHA-256 of the sorted per-file manifest is `31d446e46dc5ffcfd9a70f847079de720f42b8682f59ba214b164ab38f7a40ba`. |
| Installer Ubuntu packaging | Both archives on Ubuntu 24.04 with Python 3.12.3 and zlib 1.3 matched byte for byte and passed the Installer archive verifier. Size 15,714,137 bytes. SHA-256 `42d1d41c4a5b5e6ace96fb4c9c037abcb5ec51434161a19beb75534474f2cb8c`. |
| Packaging control | Repackaging the verified public `bundle-v2026.11.09` archive on Ubuntu reproduced its published SHA-256 `4c57b257130c90142f2e62ee9e56f928168ea03e3c3d5f6723e73b97fb836580`. Windows Python 3.14 uses zlib-ng and produced different gzip bytes for identical uncompressed tar contents. Use the Ubuntu archive for future comparison with the release workflow. |
| Static container startup | The exact built Nginx image became healthy on loopback. `/`, direct `/subscription` and the entry JavaScript matched the extracted artifact. The HTML requires revalidation and the asset has a one-year cache lifetime. |
| Source review | `git diff --check` passed for the exported snapshot. A scan of the added frontend and test lines found zero matches for the selected credential patterns. The license, Dockerfile, lockfile and workflow definitions retained their baseline contents. |

### Full compiled-browser matrix

Playwright exercised the 291 extracted Docker files through Vite preview in
Chromium at widths 320, 375, 768, 1024 and 1280. The run used controlled API
responses and kept the standard project selection and assertions. The
2,222-case run reported 2,166 first-pass cases, 4 passed on retry, 35 skipped,
and 17 failures.

Four admin subscription-deletion tests had no response configured for the
CisPay and HOT Pay agreement-status GETs. Both exact routes now return
`{ status: 'none' }` in that fixture, matching the Bot response for a
subscription without an agreement. All seven cases in
[the admin browser spec](tests/e2e/admin-upstream-flows.spec.ts) passed on
the same Docker-extracted artifact and separately on the verified November
9 archive. Only test fixture data changed. The strict unexpected-request
assertions and application source were preserved.

The 13 other failures reproduced with the same assertions on the published
November 9 Cabinet. They cover Profile account rows (6), the mobile sharing
instruction (1), Gift navigation (5) and an unmocked purchase-options GET
on an expanded subscription load-error screen (1). The four cases that
passed on retry passed three additional consecutive runs each on the
candidate with one worker. The full matrix retains its failed status.
At that checkpoint, test inputs differed from the build snapshot only by the admin fixture.
After this fixture update, the changes span 71 paths with zero overlap with
the owner's modified or untracked paths.

### Browser matrix after updating existing expectations

The 13 baseline failures were addressed in the two browser specs. The
Profile checks now use the documented identity header and keep the
account-row, spacing and link assertions. The sharing and Gift checks
verify the Profile destination in the mobile navigation. Gift also checks
that the payment choice and the send button clear the navigation and safe
area at 320×568. The subscription load-error fixture returns purchase
options independently of the subscription response that still returns 500.
The assertions continue to reject unexpected API requests.
[Profile decision](docs/profile-avatar-20261028.md) ·
[Mobile navigation decision](docs/adr/0005-mobile-section-navigation.md)

All 14 affected browser cases passed without retries on both the extracted
Docker candidate and the verified November 9 archive. The full five-width
candidate rerun exited 0. Of 2,222 cases, 2,186 passed on the first attempt,
1 passed on retry, and 35 were skipped by the existing scope guards.
The retry was a mobile-375 subscription-overview case. Its initial trace
recorded a 30-second reload timeout with a pending Google Fonts CSS request.
A focused three-run check alongside the full matrix recorded two passes
and one timeout waiting for the overview. A fresh single-worker check after
the matrix passed three consecutive runs on each of the two artifacts.
Browser settings, timeouts and retries remained the same as the preceding
full run.

The browser inputs are recorded in tree
`2807cd9e843b4aa9303c11e70f83ed3ed398d701` before this evidence entry.
The local Ubuntu archive still has SHA-256
`42d1d41c4a5b5e6ace96fb4c9c037abcb5ec51434161a19beb75534474f2cb8c`.
The follow-up changed only the two browser specs and this evidence record.

The Bot SHA differs from the published `bundle-v2026.11.09`. An authorized
release needs the applicable Installer lifecycle and transition evidence,
successful publication workflows and smoke installation of the new public
Release Bundle. Public artifact identity remains unverified for this candidate.

## HOT Pay recovery and native browser follow-up — 2026-11-20

When the response to a confirmed HOT Pay setup is lost, changing the period
keeps a recovery action for the original checkout. The action sends the same
`quote_id` and `checkout_id` and clears the stale transport error when the
server responds. An explicit `quote_expired` requires a fresh quote and
separate consent. This scope concerns a checkout in the still-open form.

The follow-up build pins the same Bot `64beb370e6d69b23d3b651f91033f3b72e9e1f56`.
It contains 290 files. SHA-256 of the sorted per-file manifest is
`3313bc7ab56fcaf85d157401fb9b5184900e2ed8b84980410fd29738d67b9f62`.
The build and TypeScript checks passed on Node 24.15.0. The expanded
Playwright run passed 536 cases on this exact manifest at widths 320, 375,
768, 1024 and 1280. The final rebuild with version-gated HOT Pay settings
produced the same manifest and passed four focused Chromium cases for the
settings menu and checkout recovery. The v5.2.0-targeted regression run
passed 46 existing browser cases with four configured skips. A build with
the final menu guard also passed two focused cases with the entry hidden for
v5.2.0. HOT Pay checkout cases used test responses.
The final `npm test -- --maxWorkers=1` run passed 1,815 tests in 230 files.
The preceding default-worker run, started alongside the native smoke,
had three five-second timeouts in the existing broadcast and loading
tests. The serial run kept the same timeout and passed all three.
`npm run check` and `git diff --check` passed.

Chromium used this compiled build with a loopback relay to the unchanged Bot
image on an internal Docker network, a fresh PostgreSQL 18 database and
Redis. Two synthetic accounts signed in through the native email route.
The owner selected the API-provided backup URL and opened its QR.
An actual zero-balance renewal returned 402 and the client opened top-up
with the existing return route. The native HOT Pay agreement and top-up
methods indicated that the provider was disabled. The second account used
the same browser context, retained its own primary address and could not
retrieve the first account's URL. The fixture's startup and health wrapper
hosted the native Cabinet router without starting Telegram polling.
The local containers and internal network were removed.

## Local v1.83.0 adaptation — 2026-11-20

Candidate source based on `392a7aff25f58e00e78a1df888220e5f1731cce1`, in an
isolated working copy. The build selects Upstream Bot `v5.3.0` /
`64beb370e6d69b23d3b651f91033f3b72e9e1f56`. The original local checkout remains
the owner's active workspace. The published baseline contains all paths from
the local checkout's committed `src/` and `tests/`, and matches its
`.github/` and `scripts/` trees.

| Evidence | Result and scope |
| --- | --- |
| Build and TypeScript | PASS on Node 24.15.0. Production build contains 290 files. SHA-256 of the sorted per-file SHA-256 manifest is `7834115fc3b0291290c7c922bbbdcc69a50b1c6bad691faf12c9c001b5de9435`. |
| Unit and static checks | `npm test` passed 1,811 tests in 230 files before the final admin key and app-list guard adjustments. The focused renewal, QR, mirror and HOT Pay suite then passed 65 tests in 6 files. `npm run check` and `git diff --check` passed. |
| Compiled browser | 267 PASS on the final build in Chromium at widths 320, 375, 768, 1024 and 1280. Local API fixtures cover the two renewal attempts with one UUID, QR after a link refresh, existing HAPP/hidden links, management, promos, mobile navigation, balance, and purchase CTA. Includes light and RTL navigation coverage. Optional events and fallback navigation requests can log local proxy errors in the mock run. |
| Exact Bot HTTP contract | PASS on the unchanged GHCR image `sha256:5b2eeee7ec2e742dbd1b20d66e5a6fb2ee76b3bb6b45d2d2def9644c340b9b7d`. Seven anonymous requests returned 401. In a separate local internal network and fresh disposable PostgreSQL 18 schema 0143, the native router and native JWT returned an owned mirror (200), rejected another account (404), rejected an old renewal (422) and stale term (409), and reported disabled HOT Pay status/options. Temporary containers and network were removed. |
| Existing 28-scenario API mock | 28 PASS on the final compiled build, plus the existing renewal server/group check. A temporary launcher selected scenarios inside the collapsed Mock Mode panel and reused the candidate test harness. The owner's helper files were preserved. |

Coverage is limited to the local candidate, the compiled-browser mocks and
the cited native requests. Provider settlement and callbacks, physical
Telegram, operator mirror domains, the production transition and public
Release Bundle gates remain unverified for this candidate.

## Актуальная граница задачи — решение владельца 2026-10-15

**Upstream Bot принимаем как рабочую основу.** Текущий план — exact Custom Cabinet
на тестовом адресе, подключение к существующему API и проверка frontend/Telegram.
Широкие backend/payment-handler/SDK/RBAC пункты в датированных evidence — история
их scope, а не новые задачи для текущего продолжения. Их статусы сохранены;
применимые frontend/Installer/Release gates остаются обязательными. Актуальный
frontend остаток находится в начале [CONTEXT.md](CONTEXT.md).

## Текущий frontend test staging — 2026-10-15

Exact0aa20cd manifest/284 файла уже подаются через существующий Caddy в отдельной
папке; все публичные HTTPS bytes совпали с прошедшей сборкой. API/health и managed
backend config сохранены, restarts/containers/DB fixtures0. Guest Chrome320/375/1280,
оферта/reload/возврат и API connection PASS. Владелец15 октября решил пропустить
реальный Telegram/device gate: **SKIPPED_OWNER_ACCEPTED**, не PASS. Текущий frontend
готов к подготовке релиза с этим ограничением; clean exact source/CI/publication/
new Bundle smoke ещё требуются. Не разворачивать тот же frontend и не тестировать
backend заново. Широкий S9 ниже остаётся датированным PARTIAL.
[Readiness/waiver](docs/releases/FRONTEND_RELEASE_READINESS_2026.10.15.md).
[Frontend staging evidence](docs/frontend-staging-20261015.md).

## Current Scoped v5 Evidence (through 2026-10-15)

The dated rows below retain their original verification scope. Later results
are consolidated here; **full S9/live remains PARTIAL**, no public Bundle or
production compatibility for the new adaptation is claimed.

| Area | Verified scope / limit |
| --- | --- |
| Custom Cabinet sandbox | Same 284-file uncommitted artifact; native Email auth, real YooKassa test success/callback/one credit, declined-card no-credit and 8 concurrent duplicate service calls PASS; initial-delivery concurrency and remaining merchant flows unverified |
| Auth / roles / devices | Owner Telegram Chrome login, four preset role assignment/revocation cycles and 99 HTTPS assertions PASS in scope; full RBAC/ABAC unverified; owner confirmed Mini App launch on Android/iOS only |
| Extended native role coverage | 34 additional HTTPS assertions / 8 permission states PASS: own custom-role CRUD, grant boundaries, multi-role union, actual expiry, deactivate/reactivate, revoke/reassign/delete cascade on the same token; two ORM fixture accounts with native HTTPS login, no manual JWT |
| Native ABAC policy scope | 31 HTTPS checks, 29 expected statuses matched / 2 failed: deny still applies from an expired assignment or inactive carrier role despite exclusion from the permission response. Native source trace/negative controls confirmed; L-ABAC-01/02 OPEN, targeted policy gate FAIL, no backend changes |
| First-local payment race fixture | Eight separate native sessions attempted; six provider-confirmed handlers overlapped before credit. Balance0→5000/transaction0→1/linked payment PASS in that observed scope; two provider reads failed, intended eight-success profile NOT_PASS. Existing test provider object in separate DB/Redis, not actual initial merchant/HTTPS delivery; L-PAY-API-01 OPEN |
| Native session recovery / logout | 35/35 HTTPS expectations matched: three native setup logins and 32 selected401/403/422/recovery cases; four concurrent refreshes, revoked replay denial and session/account isolation. Owned DB-expiry/blocked-status controls restored; refresh-only logout leaves unexpired access valid, no rotation. API-only, not automatic compiled UI/JWT lifetime/Telegram recovery proof |
| Compiled browser recovery follow-up | Two frontend startup/return fixes; final284-file manifest `024382a677dc952f64364425698eb8766260ebc5cdbb0360c1592170874c8df9`. Seven genuine native-API browser stages and two mocked regressions PASS. Local frontend + TLS API proxy, not new deployed Bundle/Telegram proof |
| Canceled payment authority / local recovery | Real previously declined sandbox object is now canceled/unpaid, reason insufficient_funds. Three new native service stages PASS: false success/paid claims, sequential repeat and missing local-row restore, balance0/transactions0/subscriptions0 and one canceled5000-kopek/RUB record. Initial SDK lookup failed before fixtures/stages; read-only2/2 recovery allowed one unstarted run. L-PAY-API-01 OPEN; actual merchant HTTPS cancellation still unverified |
| Native loopback HTTPS callback layer |14/14 selected TLS/HTTP checks PASS: certificate trust/hostname, source-header/body guards and four barrier-started native callback requests4×200 with overlapping handler intervals. Genuine provider revalidation, no credit/canceled row. Operator requests with trusted-forwarded IP fixture, not actual merchant origin or stock Caddy/main.py/public callback proof |
| Current merchant/receiver readiness audit | Owner-authenticated Merchant Profile test shop matches private test credentials; historical HTTPS URL/current expanded Caddy host and four selected events match. Same URL GET404; parent env YooKassa disabled/no shop/key, no DB overrides. E-PAY-STAND-01 is a current test-environment blocker after sandbox cleanup, not invalidation of the earlier real50 RUB callback PASS |
| Genuine public canceled merchant callback | Selected scope PASS: one owner-authorized new declined sandbox50 RUB invoice; actual payment.canceled05:33:02 UTC15 Oct/native IP PASS/owned ID/native200, independent canceled/unpaid5000/RUB/balance0/transactions0/subs0/no transaction link. Earlier pending state resolved without backend changes. Owned cleanup/exact rollback independent postflight06:57:13 UTC PASS; parent preserved, temporary receiver removed, whole parent cleanup SKIPPED_OWNER_REQUEST. No new Bundle/full S9/capture/refund/concurrency claim. See [public callback result](docs/compatibility-evidence-v1801-bot-v5-public-callback-20261015.md) |
| Follow-up source gates |1084 unit PASS with explicit `--maxWorkers=2 --testTimeout=10000`, build/both TS and focused Biome PASS. Default5s unit follow-up runs FAIL on unchanged audience-test timing; no default-policy publication PASS. Old398 cases apply only to the original artifact; full new browser matrix NOT_RUN |
| Full compiled browser matrix15 October |1146 PASS/35 configured SKIP/0 FAIL/no retries, five existing viewport projects, final284-file manifest `0aa20cd0f035ec41fd4f0270a1b4e94f04a0bd03075d92e3493334728bd170d0`. Five test-contract corrections exposed/fixed a loading-height defect in Skeleton/Dashboard;10 limited/unlimited geometry cases preserve4px allowance. Local API fixtures only; earlier NOT_RUN row is historical14 October scope. Build/both TS/focused Biome PASS;1084 unit PASS with2 workers/10s, ordinary unit1076 PASS/8 FAIL in six unchanged files, default-policy NOT_PASS. No full live/Release claim. [Evidence](docs/compatibility-evidence-v1801-bot-v5-browser-matrix-20261015.md) |
| Later local ordinary unit15 October |PASS: ordinary `npm test`,1084 tests/176 files, unchanged5s timeout; only Vitest config caps workers at2 as existing CI already does. Controlled original-source run had1082 PASS/2 FAIL with13 overlapping modules; changing only worker cap gave1084 PASS. Final ordinary command has no CLI overrides/reporters. Build/both TS/focused Biome PASS; exact284-file browser artifact unchanged,1146/35 browser evidence retained without rerun. This closes the current local unit gap, not full repository lint/CI/publication/live readiness. [Evidence](docs/compatibility-evidence-v1801-bot-v5-unit-default-20261015.md) |
| Autonomous native remainder15 October |PASS in scope:8 functional +1 setup stage on exact0aa20cd compiled artifact/genuine TLS API, legal language/fallback/cache, inactive reminder CRUD/warm cache, WS reconnect/unsaved form, owned recipient preview, real15-minute access expiry and native refresh. Read-only Remnawave connection200/connected. Current methods Stars only; public test entry module differs from exact candidate, menu normalized origin/path correct. Owned fixtures removed; independent postflight/native403 restoration PASS. Full repository Biome now PASS after semantic-preserving historical JSON formatting (40 warnings/5 infos remain); source/schema549 API declarations include one known unused wrapper. Full S9/live/Release PARTIAL/BLOCKED; exact remaining conditions documented. [Evidence](docs/compatibility-evidence-v1801-bot-v5-remaining-20261015.md) |
| Native Installer lifecycle | Exact Installer `75c49bec9c2a764e123fc0ef675f8c45fc22a1ab`, Bot `5bda3c56f0afd9f4813e9c6fa48934948b05ebae`, PG15/Redis7, Ubuntu24.04: ten same-version stages PASS with terminal transport recovery; that run's source-integrity/cleanup PASS |
| Native cross-version transition | Bot `877690a7039d1326b2c00eda3e297879b80c0678`/0127 → `5bda3c56f0afd9f4813e9c6fa48934948b05ebae`/0131: verified injected rollback to old runtime/dump/0127, then committed update; two users/balances and one synthetic legacy transaction preserved; four stages PASS, native exit0 |
| Cabinet in both Installer runs | Published reference `bundle-v2026.10.10.1`, source `1d046656fbb01a928fd54a28694e10105d4185f8`, artifact `a3f119a4548d7f49067406e1a4e15f3020d1eeff1da00490130e1600ec40d0b0`; new uncommitted adaptation was not retested by those runs |
| Last recorded test VPS state | Cross-version cleanup `SKIPPED_OWNER_REQUEST`, runtime left running for owner reinstall; no fresh state after reinstall, final DB/root archives or transition image-integrity probe |
| Remaining boundary | Remnawave read-only, Panel writes0; PG18, post-upgrade-write retention on rollback, full live and new public Bundle smoke unverified; publication evidence not accepted, no commit/Release/production |

See [sandbox evidence](docs/compatibility-evidence-v1801-bot-v5-sandbox-20261014.md),
[extended role evidence](docs/compatibility-evidence-v1801-bot-v5-rbac-extended-20261014.md),
[ABAC evidence and two OPEN limitations](docs/compatibility-evidence-v1801-bot-v5-abac-20261014.md),
[first-local payment race scope](docs/compatibility-evidence-v1801-bot-v5-payment-race-20261014.md),
[native auth recovery scope](docs/compatibility-evidence-v1801-bot-v5-auth-recovery-20261014.md),
[compiled browser recovery/fix scope](docs/compatibility-evidence-v1801-bot-v5-browser-recovery-20261014.md),
[canceled payment/local recovery scope](docs/compatibility-evidence-v1801-bot-v5-payment-state-20261014.md),
[native HTTPS callback lab scope](docs/compatibility-evidence-v1801-bot-v5-callback-https-20261014.md),
[current payment readiness/known issues audit](docs/compatibility-evidence-v1801-bot-v5-current-payment-audit-20261014.md),
[native lifecycle](../installer/docs/bot-v5-pg15-lifecycle-20261014.md) and
[native cross-version transition](../installer/docs/bot-v5-pg15-transition-20261014.md).
Previously successful frontend/schema/browser gates were not rerun.
After the new role probe, independent postflight confirmed the same running
transition stack, known fingerprint, healthy/restart0/OOMfalse, unchanged
configuration/images/core non-fixture data and removal of only the new fixtures
and temporary Email-auth DB flag. Entire VPS cleanup remains skipped.
The subsequent ABAC probe also removed only its new accounts/roles/assignments/
policies and temporary flag; independent postflight confirmed unchanged native
runtime/configuration and healthy services. Prior99/34 role checks were not rerun.
The payment fixture's new DB/Redis/worker were also removed; independent
postflight preserved the original stack/core records/configuration/images.
Provider read diagnosis found serial2/3 and parallel8/8 confirmations with
ReadTimeout→SDK AttributeError; it did not repeat or replace the financial run.
Subsequent auth recovery removed only its new accounts/refresh rows and temporary
Email-auth flag. Independent postflight 16:42:46 UTC preserved original
core/refresh projections/configuration/images and healthy services; baseline
Email login 403 restored. Thirty-five new expectations matched, API-only scope;
browser/physical-client recovery and existing OPEN limitations remain unverified.
Later final browser recovery covered selected compiled UI401/refresh-only/
transport/logout/relogin behavior; physical clients and wider recovery remain
unverified. Its fixtures/temp flag were removed; independent postflight18:19:51
UTC preserved original core/refresh/config/images and disabled login403. Parent
VPS stays running; local bridge stopped. The dated original frontend rows below
retain their original snapshot and cannot prove the new compiled bytes.
The later canceled-payment probe used a separate empty schema-only DB/Redis and
the same native image. Both attempts removed only their owned resources;
independent postflight18:56:24 UTC preserved original core/config/images and
healthy services. Read-only provider lookups/zero provider mutations; no source,
frontend, role, lifecycle or prior financial-race reruns. Terminal canceled state
and service no-credit/recovery are proved in scope, not actual merchant delivery.
The HTTPS lab then removed its own DB/Redis/worker/control root/key/cert/listener.
Postflight20:11:59 UTC preserved this stage's fresh-baseline core/config/images,
healthy parent and Caddy/UFW. Its four operator callbacks are concurrent network
requests, not provider-origin notifications or first paid credit. Earlier
L-PAY-API-01/paid race limits remain unchanged.
Read-only readiness audit21:05–21:14 UTC subsequently confirmed correct live
merchant settings after owner sign-in, but the same target is currently404 and
the parent has no configured YooKassa credentials/DB overrides. No new payment,
provider call, runtime setting or closed suite rerun. Existing issues were
reviewed from saved evidence/source; product findings and environment/readiness
limits are separated. Earlier real merchant success remains PASS in its scope.

## Locally Verified v1.80.1 Frontend Working Tree (2026-10-13)

| Item | Identity / result |
| --- | --- |
| Receiving source | `1169e3cb964caec9a9500ace89bbb53b7e5a89df` plus existing owner changes and the applied 67-file adaptation |
| Target Upstream Cabinet | `v1.80.1` / `a693d30ca6084b9a54b45a72294b99237841ef13` |
| Intended unchanged Upstream Bot | `v5.0.0` / `5bda3c56f0afd9f4813e9c6fa48934948b05ebae`; targeted VPS startup/HTTPS/API PASS; full S9 PARTIAL |
| Unit / TypeScript / build | PASS: 176 files, 1084 tests; both TS configurations; supported Node24.19.0 |
| New behavior browser cases | PASS: 30 mocked compiled-artifact cases across 320/375/768/1024/1280 |
| Full affected browser gate | Reused PASS: 398 cases, 0 failures, 14 configured skips; all source/test inputs and 284 rebuilt artifact files match the tested candidate |
| Frontend Biome | PASS: 874 files; 0 errors, 0 warnings |
| Full repository Biome | FAIL: three unchanged historical JSON format errors; 40 warnings / 5 infos from the baseline |
| Release / production | NOT_RUN; no commit, tag, public Bundle or production deployment; temporary authorized VPS smoke cleaned |

No new behavior is declared compatible with current Bot `v4.15.0` merely
because mock tests pass. Audience endpoints require the new official Bot.
DPI/BSCHEKER/Lite presentation stays excluded; official migrations remain
untouched. Classic new auto-purchase and recurring cancellation discovery
after flag-off remain OPEN. Detailed decisions and evidence are in
[the candidate sync report](UPSTREAM_V1.80.1_SYNC_REPORT.md).

## Targeted VPS Bot v5 Evidence (2026-10-13)

| Item | Verified scope / limit |
| --- | --- |
| Native runtime | Ubuntu24.04.4, Python3.14.8, PG15.19/Redis7.4.10, Bot UID1000; main.py startup and unified processor health PASS |
| Exact image / Cabinet | Bot image `sha256:43756146ee75c05e09cc0693af9a9cebc39523b1f39d01cadc183c8a3869bdd1`; exact Bot SHA above; 284-file compiled Cabinet identity `4aa5d6ba362760ebdd4f34f18f3a8f91f1de400b5736d1e74948c2d1579b2130` |
| Actual HTTPS/API | 14 checks PASS: artifact/proxy, native JWT guest/user/admin, Marketer count-only and user-list denial, FAQ parameters, exact Cashera disabled403 |
| Stability / cleanup | 60s, three healthy services, restarts0/OOMfalse; owned cleanup and independent postflight PASS; management38 files/config preserved |
| Scope | Private uncommitted artifact, not public Bundle; native warnings recorded; full Installer lifecycle, payments/concurrency, full roles/physical Telegram NOT_VERIFIED |

See [VPS runtime proof and limits](docs/compatibility-evidence-v1801-bot-v5-vps-runtime-20261013.md).
Existing frontend and local schema/contracts gates were reused without reruns.

## Partial Local Bot v5 Evidence (2026-10-13)

| Item | Verified scope / limit |
| --- | --- |
| Exact Bot source | v5.0.0 / 5bda3c56f0afd9f4813e9c6fa48934948b05ebae; all1835 tracked files unchanged |
| Local image | sha256:c1451a83c2d674e9c8bf4f9ac0f68a61f0844703d1618e3d17b158b65d50fcf3; source Dockerfile, Linux/amd64, Python3.14.8 |
| PostgreSQL15.19 / Redis7.4.10 | PASS for fresh0131, official0127→0131, repeated migration, logical0127 restore with test data, CacheService set/get/getdel |
| Selected upstream contracts | PASS: 172 tests, 0 failures/errors/skips; three required PostgreSQL cases ran; 38 deprecation warnings |
| Local ASGI routes | PASS: six cases with source router/auth, real JWT/DB; audience admin/user/guest, FAQ language parameters, exact Cashera disabled403 |
| Full S9 | PARTIAL: local run omitted full startup/proxy; subsequent targeted VPS proof above covers those checks. Installer lifecycle, real merchant/full roles/physical Telegram remain NOT_VERIFIED |

The source/schema layer has local evidence on PG15; this does not prove that
the entire v5 runtime or Installer lifecycle works on PG15, authorize PG18
migration or close existing OPEN flows. The target compose stays untouched.
See [the exact proof and remaining requirements](docs/compatibility-evidence-v1801-bot-v5-local-20261013.md).

## Open Classic Auto-Purchase Limitation (2026-09-30)

Upstream Bot `v4.15.0` / `877690a7039d1326b2c00eda3e297879b80c0678`
saves Cabinet classic purchases as `subscription_purchase`, which its top-up
dispatcher does not support. Source/build compatibility and the historical
Installer lifecycle rows below do not prove this payment flow. Local Custom
Cabinet changes correct the CTA text and route ordinary paid classic renewal
through the supported `extend` flow; they do not fix new auto-purchases or
prove real server-side renewal. See
[`the defect and revalidation contract`](docs/known-issues/classic-auto-purchase.md).
For Release Bundle `v2026.09.30`, the owner explicitly approved publication
with manual confirmation of new classic purchases after top-up on 2026-09-30.
This release-specific exception does not close the defect, prove server-side
renewal, waive other applicable gates or authorize a production transition.

## Verified v1.79.0 Release Gate (2026-09-25)

This combination passed the source, immutable publication, full Installer
lifecycle and targeted final-Bundle smoke gates. It is not a production row;
the current production baseline remains the verified `v1.74.0` combination
recorded below.

| Item | Exact identity or decision |
| --- | --- |
| Receiving Custom Cabinet checkpoint | `80caeac6b756f208543a6c3f891877a4547c7d73` on `sync/upstream-v1.79.0` |
| Integrated Custom Cabinet application source | `a772599846d58e86367d8ac5684630cfa3f471f4` |
| Custom Cabinet release source | `cabinet-v2026.09.25.1` / `ddf2a37c827c760ee699fc56bb17bfc00ff38e9b` |
| Installer / Release Bundle | `v2026.09.25` / Installer `b54219d34a582e393f397a4441c6aacc52f274a8` / Bundle identity `b9c8fcda699344f252c4b9fa5509f2f9034fc8515ab18139174d5fcdb643be06` |
| Custom Cabinet artifact | `e2a8dad22ab68705eb0fd937deac14a1679d386c90961798b3492346ce2a9c78` |
| Previous Upstream Cabinet | `v1.74.0` / `57810c7da24b5c142371ed83a6ad5e43a591d454` |
| Target Upstream Cabinet | `v1.79.0` / `821c7b71823573a756de00418acb25118ede1c9c` |
| Contract-verified Upstream Bot source | `v4.15.0` / `877690a7039d1326b2c00eda3e297879b80c0678`; supported fresh schema and `0119 -> 0127` upgrade passed in isolation |
| Package metadata | `1.79.0`; committed in the application source above |
| Simple/Lite Mode | Upstream Bot endpoint remains in the exact backend; no client, storage key, setting, route or presentation branch exists in Custom Cabinet |
| BSCHEKER/reachability/GEO | Present in the official Upstream Bot backend; intentionally unsupported and absent in Custom Cabinet frontend |

All 78 incoming Upstream Cabinet commits and 340 changed paths are classified
in [`UPSTREAM_V1.79.0_SYNC_REPORT.md`](UPSTREAM_V1.79.0_SYNC_REPORT.md). The
candidate passed 158 test files / 936 tests, type-check, production build, the
affected Biome scope, `git diff --check` and a focused system-Chrome Farsi RTL
check at 390 x 844. The exact Bot source proof passed 145 focused tests.

The 133-file source snapshot also passed a complete Codex Security diff review
with no findings. The public Release assets passed independent unauthenticated
checksum, manifest, provenance, exact-source and archive-safety verification.
The disposable Ubuntu 24.04 gate passed both the standard lifecycle and a
targeted `0119 -> 0127` upgrade lifecycle, including rollback/recovery,
uninstall and final postflight. A final public-Bundle fresh install also passed
with exact runtime identities and public health checks. Production remains a
separate owner-authorized transition.

## Verified v1.74.0 Source Compatibility (2026-09-13)

This is a verified source-integration contract, not a Release Bundle or
production row. The application source is committed and merged to `main`.

| Item | Exact identity or decision |
| --- | --- |
| Receiving Custom Cabinet checkpoint | `bff2f9434d38fe1d69050d25fb53337fb7c204eb` |
| Integrated Custom Cabinet application source | `4b84e749cd797deb852b1cd8d92b70acb9d8b951` |
| Custom Cabinet `main` merge | `33f122cdc5d6bc9e15fad4853a9451b91935ab45` |
| Previous Upstream Cabinet | `v1.71.1` / `5ade78f506fd0e102d70e2d59af4aa97ef9c164b` |
| Target Upstream Cabinet | `v1.74.0` / `57810c7da24b5c142371ed83a6ad5e43a591d454` |
| Verified Upstream Bot source | `v4.10.0` / `9fcebfd7bc075dcca1bb9d1514740039208b906a` |
| BSCHEKER/reachability/GEO | Present in the official Upstream Bot backend; intentionally unsupported and absent in Custom Cabinet frontend |

The 44 incoming Upstream Cabinet commits and 129 changed paths, plus all 110
incoming Upstream Bot commits and 238 changed paths, are classified in
[`UPSTREAM_V1.74.0_SYNC_REPORT.md`](UPSTREAM_V1.74.0_SYNC_REPORT.md). Release
Bundle `v2026.09.21.1` was subsequently authorized, deployed and verified in
production as recorded below.

## Verified v1.74.0 Release and Production Gate (2026-09-21)

| Component | Exact identity | Status |
| --- | --- | --- |
| Custom Cabinet | `cabinet-v2026.09.21.1` / `aec198424aa0b489db6d07d1af92bd704aa7c518`; package `1.74.0` | Published; local and GitHub gates passed |
| Upstream Cabinet | `v1.74.0` / `57810c7da24b5c142371ed83a6ad5e43a591d454` | Exact integrated baseline |
| Upstream Bot | `v4.10.0` / `9fcebfd7bc075dcca1bb9d1514740039208b906a` | Exact targeted-smoke runtime |
| Installer | `v2026.09.21.1` / `b54219d34a582e393f397a4441c6aacc52f274a8` | Existing exact lifecycle proof reused |
| Release Bundle | `v2026.09.21.1` / `991c6ec42053876ae6079d82faee14dc7a6e65157fd9d3c8ada3875795b768af` | Public assets, targeted Ubuntu 24.04 install and production rollout passed |

Unit, type, production-build and browser gates passed, including 793 unit tests
and 554 browser tests with 24 configured skips. All six public assets,
checksums, provenance, exact source identities and archive safety passed.
Targeted fresh installation finished with `outcome=committed`, exact runtime
identities, three containers, Cabinet/instruction/branding HTTP `200`, unified
health `ok`, app-shell `no-store` and complete cleanup. Full authenticated
Telegram staging and physical-device gates remain `BLOCKED`; see
[`LIVE_CHECK_REPORT_2026.09.21.md`](LIVE_CHECK_REPORT_2026.09.21.md).
Production Protected Update later completed with `outcome=committed`; exact
runtime identities, preserved volumes/schema, infrastructure checks and an
owner-authenticated read-only browser smoke passed.

The earlier `v2026.09.21` publication must not be used. It contains a
nonexistent PostgreSQL digest discovered by targeted fresh-install smoke. Its
assets remain unchanged for audit history and the corrected Bundle was
published under `v2026.09.21.1`.

## Verified v1.71.1 Source Compatibility (2026-09-12)

This is a verified source-integration contract, not a new Release Bundle or
production row.

| Item | Exact identity or decision |
| --- | --- |
| Receiving Custom Cabinet base | `e0b623e1cbe83b1697c24325ccb98c27ba6cdd46` from `origin/main` |
| Integrated Custom Cabinet application source | `743cf0c69d49806354daa89fb8075fe7d2cef363` |
| Previous Upstream Cabinet | `v1.69.1` / `3da34239d1c1c7b87a0184e74d49bde43ea88b89` |
| Target Upstream Cabinet | `v1.71.1` / `5ade78f506fd0e102d70e2d59af4aa97ef9c164b` |
| Verified Upstream Bot source | `v4.7.1` / `cd903b7cfd3bac6e08e571904662c88e8c151d1d` |
| BSCHEKER | Present in the official Upstream Bot backend; intentionally unsupported and absent in Custom Cabinet frontend |

The 80 incoming Upstream Cabinet commits and 264 changed files are classified
in [`UPSTREAM_V1.71.1_SYNC_REPORT.md`](UPSTREAM_V1.71.1_SYNC_REPORT.md).
`src/noBscheker.guard.test.ts` protects the frontend exclusion during the normal
unit-test gate. The exact Custom Cabinet commit passed 757 unit/component/API
tests, type-check, production build, Biome with zero errors and a full local
system-Chrome matrix with 464 passes plus 24 configured skips. Exact Bot
contract suites passed; eight full-suite repository-policy checks remain
`BLOCKED` only by their native-Windows path/order assumptions. See the sync
report for the exact test inventory and limitations.

## Current Production Baseline

| Component | Version or reference | Exact source |
| --- | --- | --- |
| Production Custom Cabinet | `v1.74.0`; current production release | `cabinet-v2026.09.21.1` / `aec198424aa0b489db6d07d1af92bd704aa7c518` |
| Previous production Custom Cabinet | `v1.74.0`; rollback reference | `cabinet-v2026.09.14.1` / `fd91218cdcdedc38cd4be24b9f5c16ccb9b5caeb` |
| Upstream Cabinet baseline | `v1.74.0` | `57810c7da24b5c142371ed83a6ad5e43a591d454` |
| Upstream Cabinet source | Repository | <https://github.com/BEDOLAGA-DEV/bedolaga-cabinet.git> |
| Upstream Bot | `v4.10.0`; production runtime | `9fcebfd7bc075dcca1bb9d1514740039208b906a` |
| Installer | Production `v2026.09.21.1` | `b54219d34a582e393f397a4441c6aacc52f274a8` |
| Production Release Bundle | `v2026.09.21.1`; `rollback-compatible` | `991c6ec42053876ae6079d82faee14dc7a6e65157fd9d3c8ada3875795b768af` |
| Previous production Release Bundle | `v2026.09.14`; `rollback-compatible` | `e9e3710d066644674ab12c83b650ae926985f7efd46b192a610e6452503b823e` |
| Node.js development baseline | 24.15+ | Declared in `README.md` |

The current source-integration target is recorded in [`UPSTREAM.md`](UPSTREAM.md).
It does not replace the production baseline above: source compatibility or
publication alone is not deployment proof, while the table is backed by the
recorded production transition and independent verifier.

## Historical Verified v1.69.1 Release and Production Gate (2026-09-07)

This combination passed the complete applicable release and production gate.

| Component | Exact identity | Status |
| --- | --- | --- |
| Custom Cabinet | `cabinet-v2026.09.07.1` / `27f94c818435044ef7b58fcd0ed7de119331cfb8`; package `1.69.1` | Published, deployed and browser-smoked |
| Upstream Cabinet target | `v1.69.1` / `3da34239d1c1c7b87a0184e74d49bde43ea88b89` | Remote tag/SHA and complete integration inventory verified |
| Upstream Bot | `v4.5.0` / `07f3c6081233f5517200e62ad7be70aaa58ef27c` | Exact production runtime verified |
| Installer | `v2026.09.07.1` / `b54219d34a582e393f397a4441c6aacc52f274a8` | Full disposable Ubuntu 24.04 lifecycle and production management/runtime verification passed |
| Release Bundle | `v2026.09.07.1` / `7f234e7672be8fe68be2102ab0655e6a3735c07b2169a14c76c30491e7f99629` | Published assets independently verified; Protected Update committed in production |

Upstream Bot v4.4.0 is not compatible with the complete v1.69.1 frontend.
v4.5.0 first supplies web Telegram new-user consent payloads, authenticated
`GET /cabinet/auth/me/avatar`, and `GET /cabinet/branding/favicon`. Exact Bot
v4.5.0 source commits are `58e9050c8d34a6ec7ae725b8706be46be1536448`,
`17b382532f94a4c89220124f1dde25a88b5c454f`, and
`46a7590c34ba778efbbcfcb4c1a617bc1a175c40`.

The full lifecycle covered Bot, PostgreSQL/Redis, migrations 0107-0114, pinned
image digests, injected rollback/recovery, the exact Release Bundle and a clean
uninstall. Production then passed the protected migration from `0106` to
`0114`, exact identity checks, Status, Diagnostics, service/public health and
authenticated browser smoke. See `LIVE_CHECK_REPORT_2026.09.07.md`.

The separately published `v2026.09.07` Bundle was never deployed and is
superseded because a migration-export race was found after publication. Its
immutable assets remain unchanged; use `v2026.09.07.1`.

## Historical Post-Bundle Custom Cabinet Update (2026-09-03)

The source reference for the latest production update on `2026-09-03` is
`2346ea323030e2330fff90dcf01756db68cdbbcf`. The owner supplied an Installer
update log showing a fast-forward from `7c88d7bc` to `2346ea32`, a completed
frontend build and a successful update, then confirmed the buttons work.
This is a source update directly from `main`, not a newly published or verified
Release Bundle. Existing immutable tags and Bundle records below are unchanged.

The later support-header layout change in
`13ec9332f49a276f6afdce8b698b78eb0902293c` was included in Custom Cabinet
release `cabinet-v2026.09.05.1`; release commit
`5cf81e74dcacad02336e57af6f71d490688cdf88` adds only release documentation.
Neither commit is evidence that the exact tagged source was installed on the
VPS.

The earlier authenticated production browser smoke on `2026-09-02`, for source
`7c88d7bc0839608e3a652a9ee0d338922c5b7713`, passed for
Dashboard, subscription management, devices, Connection, Balance, Profile and
Support. It checked the device counter, automatic expansion of additional
options, hidden location management, shortened copy, session persistence after
reload and narrow layout, with no observed console errors or warnings. The
owner separately confirmed the Admin button, not the complete administrative
console. No payment, settings mutation or device deletion was performed.

For `7c88d7b`, pre-publication source checks passed: Biome, 286 unit tests,
TypeScript, production build and Playwright (299 passed, 6 configured skips).
These are historical results, not a full browser-gate result for `13ec933`.
The source checks and the browser smoke do not establish an exact new Bot/Bundle
compatibility record. The owner-supplied update log was not followed by an
independent inspection of the VPS Git SHA, Installer, Upstream Bot, image digests,
database schema, Bundle metadata, server logs or complete network status.
VPS diagnostics were excluded by the owner; physical-device and
staging checks remain unverified.

Previous owner-confirmed working source:
`7c88d7bc0839608e3a652a9ee0d338922c5b7713`; the earlier confirmed source was
`4638234f8bb9de8816263fe69df8709f66041513`. These are not evidence of a prepared
rollback artifact on the VPS.

## Historical Release Publication Gate (2026-09-05)

Functional source under test:
`13ec9332f49a276f6afdce8b698b78eb0902293c`. The immutable release tag points to
`5cf81e74dcacad02336e57af6f71d490688cdf88`, which adds only documentation to
the tested application source.

- PASS: 286 unit tests in 39 files, Biome (600 files), TypeScript and production
  build. All 69 instruction PNGs decoded with CRC checks; working-tree and built
  copies match the source commit.
- PASS: release-delta checks for secret patterns, private paths and public
  branding; no findings in the checked changes. These checks do not certify
  every possible secret format.
- GitHub CI, Security Audit and CodeQL passed for the exact source commit.
- Browser gate is not passed: the initial full matrix returned 382 passed,
  6 configured skips and 2 failures. Twelve isolated repeats passed unchanged,
  but the second full matrix without a concurrent build also returned
  382 passed, 6 configured skips and 2 failures: untranslated-key rendering in
  Telegram login and Dashboard recommendations on mobile-320.

The UI can retain translation keys instead of labels while locale resources
load asynchronously. The symptom is confirmed; a controlled loading-order
regression test and a fix are still needed. Passing isolated reruns does not
establish that this defect is fixed. On `2026-09-05`, the owner explicitly
accepted this known limitation for the current release and deferred its fix to
a later task. This decision authorizes continuing publication but does not turn
the browser failures into `PASS`.

- PASS: Custom Cabinet `cabinet-v2026.09.05.1` and Release Bundle
  `v2026.09.05` were published from exact immutable sources. The Bundle workflow
  passed contract tests, two deterministic builds, manifest validation, draft
  re-download verification and public promotion.
- PASS: all six public assets were downloaded without authentication. Both
  checksum sidecars, source identities, manifest and provenance, archive
  safety and byte-identical Installer archive verification passed.
- SKIPPED BY OWNER: the separate targeted disposable-VPS installation. The
  owner had already updated Custom Cabinet from `main` and considered another
  installation unnecessary. That earlier update was reported at `2346ea3`, so
  it does not prove installation of the exact release commit `5cf81e7` or the
  exact Release Bundle combination.

Historical manual gates remain `BLOCKED`; see
`LIVE_CHECK_REPORT_2026.09.05.md`.

## Historical Release Verification (through 2026-08-28)

Production had separate management and runtime reference points at the recorded
verification date. The management Installer was `v2026.08.25`, while the running
Release Bundle was `v2026.08.24`. That management-only update did not run
Protected Update and did not change the runtime identities below. The newer
`v2026.08.28` Bundle was published and passed a fresh targeted installation on
the disposable integration VPS, but it was not deployed to production at that
date. These identities are a historical baseline, not the complete current
runtime after the source update above. Physical-device and staging product
gates remain `BLOCKED`; they are not implied by publication or infrastructure
smoke results.

| Item | Exact value or result |
| --- | --- |
| Management Installer | `v2026.08.25` / `27e73f662297bbfe459af86cbe00b2a132d8ac0e`; management-only production update `PASS` |
| Runtime Release Bundle | `v2026.08.24`, policy `rollback-compatible`; Installer tag commit `462f3fb315f063a90522cd6e3ffc718434e516f9` |
| Latest published candidate | Release Bundle `v2026.08.28`; Custom Cabinet `cabinet-v2026.08.28.1` / `2a49b1350ab98e177c0d62d26462381aeca97648`; production deployment `NOT STARTED` |
| Upstream Bot | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` |
| Production Custom Cabinet | `cabinet-v2026.08.24.4` / `3250e3a7f31fc2dc6f2c7779a42d86cf99a03210` |
| Cabinet artifact SHA-256 | `a8214dcbc09acda7f0598132c43794ed235c333440530173e8569614519100a8`; deterministic publication and public re-download passed |
| Candidate Cabinet artifact SHA-256 | `a81eb93700c734959711db3857d89326d8c3057911f248e34f5bdb6a974cc283`; deterministic publication, public re-download and fresh disposable-VPS installation passed |
| Runtime images | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2` |
| Database schema | Revision `0106`; production migration and rollback-compatible transition `PASS` |
| Production technical verification | `PASS`: baseline, Status, Diagnostics, three healthy services, exact Git/image/volume identities, public Cabinet, Remnawave, Telegram webhook and authorized browser smoke |
| Management-only verification | `PASS`: Status and Diagnostics before/after, launcher execution and unchanged container IDs, image IDs, volumes, Git SHAs, schema and runtime configuration hashes |
| Local and publication gates | `PASS`: Biome, unit tests, type-check, production build, targeted browser checks, deterministic assets, checksums, manifest, provenance and public asset verification |
| Physical-device and staging product gates | `BLOCKED`: real Telegram Android/iOS, physical screen reader, authenticated staging matrix, initial Remnawave synchronization and live Remnawave `3.3.0+` GeoCheck are not technical passes |
| Verification dates | Runtime transition `2026-08-24`; management-only Installer update `2026-08-25`; latest candidate `2026-08-28` |

## Release Bundle Record

The following rows passed the Release Bundle contract and deterministic artifact
gate. The Installer identity passed the full disposable Ubuntu lifecycle;
Cabinet-only bundles may reuse that exact proof when all protected identities and
contracts remain unchanged, followed by a targeted smoke installation. Each
row retains its own dated product sign-off and residual risks.

| Release Bundle | Installer commit | Upstream Bot tag/SHA | Custom Cabinet tag/commit | Upstream Cabinet baseline SHA | Runtime images | Verification date | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `v2026.08.9` | `a5af6c72069a98b42e97cfb17ebcf1d59443324f` | `v4.0.0` / `f553d1896dcd347fd74012f6394fd2277161bdd1` | `0f9794d48e43e428b6f3d4634b84d82fda0eb0ba` | `b866bebeeb6032db4baa3869a4917316fe8e0453` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-17 | Published and deployed to disposable integration VPS; full product live sign-off is `BLOCKED`; see `LIVE_CHECK_REPORT_2026.08.9.md` |
| `v2026.08.15` | `a5af6c72069a98b42e97cfb17ebcf1d59443324f` | `v4.0.0` / `f553d1896dcd347fd74012f6394fd2277161bdd1` | `cabinet-v2026.08.21.2` / `3f7bb3146977f1496f2f453c5ca1b362b3731c00` | `b866bebeeb6032db4baa3869a4917316fe8e0453` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-22 | Published assets independently verified; exact Installer lifecycle proof reused because protected identities/contracts were unchanged; targeted Protected Update and postflight passed on the disposable integration VPS with `outcome=committed`; full product live sign-off remains `BLOCKED`; see `LIVE_CHECK_REPORT_2026-08-21_ALL_PAGES.md` |
| `v2026.08.16` | `a5af6c72069a98b42e97cfb17ebcf1d59443324f` | `v4.0.0` / `f553d1896dcd347fd74012f6394fd2277161bdd1` | `cabinet-v2026.08.22.1` / `3d057140fdf26f55ca6a390cc9bca0261e0161ff` | `b866bebeeb6032db4baa3869a4917316fe8e0453` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-22 | Published assets and exact identities verified; fresh targeted installation and guest smoke passed on the disposable integration VPS with `outcome=committed`; full product live sign-off remains `BLOCKED`; see `LIVE_CHECK_REPORT_2026.08.16.md` |
| `v2026.08.17` | `a5af6c72069a98b42e97cfb17ebcf1d59443324f` | `v4.0.0` / `f553d1896dcd347fd74012f6394fd2277161bdd1` | `cabinet-v2026.08.22.2` / `23c9889f6ab1ad514faf36ad9cbf66dc5407ad44` | `b866bebeeb6032db4baa3869a4917316fe8e0453` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-22 | Published assets and exact identities independently verified; protected identities and contracts are unchanged, so the exact Installer lifecycle proof was reused; targeted Protected Update, postflight and guest browser smoke passed on the disposable integration VPS with `outcome=committed`; full product live sign-off remains `BLOCKED`; see `LIVE_CHECK_REPORT_2026.08.17.md` |
| `v2026.08.18` | `8d5feb922958f6d3deed0f837060059d1919b356` | `v4.0.0` / `f553d1896dcd347fd74012f6394fd2277161bdd1` | `cabinet-v2026.08.22.2` / `23c9889f6ab1ad514faf36ad9cbf66dc5407ad44` | `b866bebeeb6032db4baa3869a4917316fe8e0453` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-22 | Installer-only Bundle; exact Installer SHA passed the full disposable Ubuntu 24.04 lifecycle and final postflight; public assets, fresh targeted installation, `outcome=committed`, doctor, health, app-shell `no-store`, missing-asset `404` and guest browser smoke passed on the disposable integration VPS; full product live sign-off remains `BLOCKED`; see `LIVE_CHECK_REPORT_2026.08.18.md` |
| `v2026.08.19` | `8d5feb922958f6d3deed0f837060059d1919b356` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.1` / `0a0062b96f467aa04cc460db925f7d116d411e94` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-24 | Published immutable assets independently downloaded and verified; Cabinet SHA-256 `94f974dc4293cfdc99b73a4803a5c90b7351c60d9287e13d5230897aa82292a5`, Installer archive SHA-256 `89f1add764f6b6519e2dd3aaa8179479e32dcdf405c446bc1cb37b44d2a6f75a`; fresh persistent installation, doctor and independent postflight passed on the disposable integration VPS with `outcome=committed`; owner waived the remaining manual gates, which are not technical passes; production deployment was not performed; see `LIVE_CHECK_REPORT_2026.08.19.md` |
| `v2026.08.20` | `8d5feb922958f6d3deed0f837060059d1919b356` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.2` / `4fc5eee26d6364459a96eee96f6eba23e703b7f0` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-24 | Exact Installer lifecycle proof reused because Installer, Bot, image digests, Release Bundle contract and target OS were unchanged; 6 public assets, checksums and provenance passed; targeted Protected Update and independent smoke passed on the disposable integration VPS with `outcome=committed`; manual gates remain outstanding and production was not accessed; see `LIVE_CHECK_REPORT_2026.08.20.md` |
| `v2026.08.21` | `8d5feb922958f6d3deed0f837060059d1919b356` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.3` / `251729c970c1ba9cc342e5b7e5938594a5b8c67c` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-24 | Published without rerunning the full local gate at the owner's request; the immediately preceding Biome, type, unit, build and targeted browser checks had passed; public checksums passed; targeted Protected Update committed on the disposable integration VPS and exact SHA, three containers, Cabinet `200` and webhook default `404` were confirmed; Installer doctor was not rerun and production was not accessed |
| `v2026.08.22` | `8d5feb922958f6d3deed0f837060059d1919b356` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.4` / `3250e3a7f31fc2dc6f2c7779a42d86cf99a03210` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-24 | Exact Installer lifecycle proof reused because Installer, Bot, image digests, Release Bundle contract and Ubuntu 24.04 were unchanged; Biome, unit, type, build and targeted browser gates passed; all six public assets, checksums, provenance and exact source identities passed; targeted Protected Update committed on the disposable integration VPS and exact SHA, artifact hash, three containers, Cabinet `200` and webhook default `404` were confirmed; production was not accessed |
| `v2026.08.24` | `462f3fb315f063a90522cd6e3ffc718434e516f9` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.4` / `3250e3a7f31fc2dc6f2c7779a42d86cf99a03210` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-24 | Immutable public assets, checksum, manifest, exact source identities, full disposable Ubuntu 24.04 lifecycle and final postflight passed. Production transition passed baseline, migration, Status, Diagnostics, exact runtime identity, health and authorized browser smoke. Physical-device and staging product gates remain `BLOCKED`. |
| `v2026.08.25` | `27e73f662297bbfe459af86cbe00b2a132d8ac0e` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.24.4` / `3250e3a7f31fc2dc6f2c7779a42d86cf99a03210` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-25 | Exact Installer commit passed local gates, a clean full disposable Ubuntu 24.04 lifecycle, final postflight, immutable publication and independent public asset verification. Production received only the management Installer and launcher; Protected Update was not run, so the running runtime Release Bundle remains `v2026.08.24`. Physical-device and staging product gates remain `BLOCKED`. |
| `v2026.08.26` | `27e73f662297bbfe459af86cbe00b2a132d8ac0e` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.26.1` / `e4002ebe225ea32a047d86ce311f26d4071a61bc` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-26 | Exact Installer lifecycle proof reused because the Installer commit, Bot SHA, image digests, Bundle contract and Ubuntu target are unchanged. Custom Cabinet gates, deterministic publication and independent public asset verification passed. A fresh targeted installation committed on the disposable integration VPS; doctor, exact source identities, three containers, Cabinet HTTP `200`, webhook default `404` and complete cleanup passed. Production was not accessed; see `LIVE_CHECK_REPORT_2026.08.26.md`. |
| `v2026.08.28` | `27e73f662297bbfe459af86cbe00b2a132d8ac0e` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.08.28.1` / `2a49b1350ab98e177c0d62d26462381aeca97648` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-08-28 | Exact Installer lifecycle proof reused because the Installer commit, Bot SHA, image digests, Bundle contract and Ubuntu target are unchanged. Custom Cabinet and GitHub gates, deterministic publication and independent public asset verification passed. A fresh targeted installation committed on the disposable integration VPS; doctor, exact source identities, three containers, Cabinet and branding HTTP `200`, unified health `ok`, webhook default `404` and complete cleanup passed. Production was not accessed; see `LIVE_CHECK_REPORT_2026.08.28.md`. |
| `v2026.09.05` | `27e73f662297bbfe459af86cbe00b2a132d8ac0e` | `v4.1.0` / `49b05d5ab79dd9bb92f0404bb0066cda8a175649` | `cabinet-v2026.09.05.1` / `5cf81e74dcacad02336e57af6f71d490688cdf88` | `2192484b011068d8cb75c61a6aeaada1d06115aa` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-09-05 | Exact Installer lifecycle proof reused because the Installer commit, Bot SHA, image digests, Bundle contract and Ubuntu target are unchanged. Custom Cabinet checks, GitHub gates, deterministic publication and independent verification of six public assets passed. The owner accepted the known asynchronous translation-loading defect and skipped a separate disposable-VPS installation because Custom Cabinet had already been updated from `main`; that earlier update does not prove the exact tagged source or Bundle combination. Full product live sign-off remains `BLOCKED`; see `LIVE_CHECK_REPORT_2026.09.05.md`. |
| `v2026.09.07.1` | `b54219d34a582e393f397a4441c6aacc52f274a8` | `v4.5.0` / `07f3c6081233f5517200e62ad7be70aaa58ef27c` | `cabinet-v2026.09.07.1` / `27f94c818435044ef7b58fcd0ed7de119331cfb8` | `3da34239d1c1c7b87a0184e74d49bde43ea88b89` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:e67514e5d0f6c46656005e1b693b2ec9d52e80b641307de684d4a015ba7a4eaf`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-09-07 | Full disposable Ubuntu 24.04 Installer lifecycle, rollback injection/recovery, deterministic publication and independent verification of six public assets passed. Production management update preserved runtime identities; a full migration package was copied off-host and checksum-verified; Protected Update migrated Alembic `0106` to `0114` with `outcome=committed`. Exact identities, Status, Diagnostics, three healthy services, public health, Telegram webhook and authenticated read-only browser smoke passed. The prior `v2026.09.07` publication was never deployed and is superseded. See `LIVE_CHECK_REPORT_2026.09.07.md`. |
| `v2026.09.14` | `b54219d34a582e393f397a4441c6aacc52f274a8` | `v4.10.0` / `9fcebfd7bc075dcca1bb9d1514740039208b906a` | `cabinet-v2026.09.14.1` / `fd91218cdcdedc38cd4be24b9f5c16ccb9b5caeb` | `57810c7da24b5c142371ed83a6ad5e43a591d454` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:e67514e5d0f6c46656005e1b693b2ec9d52e80b641307de684d4a015ba7a4eaf`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-09-14 | Previous production Bundle and rollback reference for the 2026-09-21 transition. |
| `v2026.09.21` | `b54219d34a582e393f397a4441c6aacc52f274a8` | `v4.10.0` / `9fcebfd7bc075dcca1bb9d1514740039208b906a` | `cabinet-v2026.09.21.1` / `aec198424aa0b489db6d07d1af92bd704aa7c518` | `57810c7da24b5c142371ed83a6ad5e43a591d454` | PostgreSQL digest is invalid in this immutable Bundle; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2` | 2026-09-21 | `DO NOT USE`. Targeted installation failed while resolving the nonexistent PostgreSQL digest. Assets remain unchanged; superseded by `v2026.09.21.1`. |
| `v2026.09.21.1` | `b54219d34a582e393f397a4441c6aacc52f274a8` | `v4.10.0` / `9fcebfd7bc075dcca1bb9d1514740039208b906a` | `cabinet-v2026.09.21.1` / `aec198424aa0b489db6d07d1af92bd704aa7c518` | `57810c7da24b5c142371ed83a6ad5e43a591d454` | PostgreSQL `postgres@sha256:4006528dcbdd9be8c1aaa50389caea4e93c46d6f54c3533bcd3253725e526e23`; Redis `redis@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2`; Node `node@sha256:e67514e5d0f6c46656005e1b693b2ec9d52e80b641307de684d4a015ba7a4eaf`; Nginx `nginx@sha256:4a73073bd557c65b759505da037898b61f1be6cbcc3c2c3aeac22d2a470c1752` | 2026-09-21 | Current production Bundle. Public verification and targeted fresh installation passed; production Protected Update then committed with preserved schema/volumes, exact identities, full technical verifier and owner-authenticated read-only browser smoke. Full Telegram staging and physical-device gates remain `BLOCKED`; see `LIVE_CHECK_REPORT_2026.09.21.md`. |

Use this format for every released combination:

| Release Bundle | Installer commit | Upstream Bot tag/SHA | Custom Cabinet tag/commit | Upstream Cabinet baseline SHA | Runtime images | Verification date | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `vYYYY.MM.N` | exact SHA | exact tag and SHA | immutable tag and SHA | exact SHA | immutable digests | YYYY-MM-DD | known constraints |

## Update Rules

Do not infer compatibility from matching version numbers. Verify the API and
runtime behavior against the exact Upstream Bot source selected for the Release
Bundle.

When Upstream Cabinet changes an API contract, WebSocket event, permission,
payment flow, deep link or Telegram behavior, record the minimum compatible
Upstream Bot source.

Do not update this matrix at the start of an integration. Update it only after
the selected Custom Cabinet commit and Upstream Bot source pass the applicable
tests and browser/platform smoke checks.

Do not replace an existing Release Bundle row or asset. Publish a changed
combination under a new immutable tag.
