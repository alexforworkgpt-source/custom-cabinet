# Upstream Provenance

## Local v1.84.0 adaptation — 2027-01-01

Custom Cabinet adapts Upstream Cabinet `v1.83.0..v1.84.0` from
`9e42f02ce562636a18cb18ab093ba6d9af219287` to
`2bc58a8f1f8ede607efbecb7352cdfa38922c896`. The receiving Custom
Cabinet HEAD was `4914bd39cc5411ad3c6d2564a38dd8878ddb1dd1`
with preserved local owner changes. The published stable reference is
`cabinet-v2026.12.17` / `0347d6b49118c886c438e3db378fc7cf6e1ef0ff`.

The selected Upstream Bot is `v5.4.0` /
`bbcdac1cd47729b848e125e47917fb25e36794bd`. The upstream Bot is
the unchanged API source. Local acceptance covers the independent R1–R8
checkpoint and the subsequent R9 raffle adaptation. R10 snow effects and
settings are intentionally excluded under ADR 0008.

The integration retains the Custom Cabinet design, existing acquisition
and payment flows, account ownership and session boundaries, and exact
upstream attribution. R9 adds the participant form and consent, public
numbers, dashboard promotion, admin editor, protected live draw and
prize handover using existing Bot contracts.

The tested application input manifest is
`439e4a6b3b91609674834fd9e08e4b9dbf7da4cd9681ebe353ac2995a9ca815e`.
The compiled artifact fingerprint is
`159f2ee3dea16a3643bd9b71fc84ffe9130b277e9bb2a04249c77c3271b7e12b`.
Documentation was recorded after the local source and artifact gates.
The package metadata remains `1.79.0`; no Custom Cabinet or Release Bundle
tag was assigned.

See [local compatibility](COMPATIBILITY.md#local-v1840-adaptation--2027-01-01),
[ADR 0008](docs/adr/0008-adapt-upstream-v1.84.0-bot-v5.4.0.md) and the
[upstream comparison](https://github.com/BEDOLAGA-DEV/bedolaga-cabinet/compare/9e42f02ce562636a18cb18ab093ba6d9af219287...2bc58a8f1f8ede607efbecb7352cdfa38922c896).

## Local v1.83.0 adaptation — 2026-11-20

Custom Cabinet retains its recorded v1.79.0 provenance. This update adapts
Upstream Cabinet `v1.82.0..v1.83.0` from
`72f80bad714d63213c6a91e12a55c6523e86026c` to
`9e42f02ce562636a18cb18ab093ba6d9af219287` onto published Custom Cabinet
`392a7aff25f58e00e78a1df888220e5f1731cce1`. The receiving code matches
`cabinet-v2026.11.09` / `8244ab830add751ef51ba8b5943eed3691bd197f`.

- `0f38b78`, `4c82fc8`, `50a2b7c` and `8d42e50` adapt the renewal request,
  traffic purchase feedback, tariff switch eligibility and CisPay setup.
  `3859ce6` and `7c20439` integrate these behaviors upstream.
- `f5a4e93` adapts backup addresses in Dashboard, the subscription list,
  Connection and QR. Simple/Lite Mode is outside the current product scope.
- `616b700` adapts HOT Pay checkout and recurring authorization inside the
  existing purchase, balance, gift, subscription and admin flows.
  `b8215c1` integrates the two v1.83.0 features upstream.
- `830c467` adjusts a specific upstream broadcast test timeout. The existing
  Custom Cabinet broadcast test setup is retained. `5c128dc`, `e29d929`,
  `fa6b577`, `18b4837`, `938fcd0`, `35e7d8e`, `e7b1b3a` and `9e42f02`
  supply release metadata or CI changes. Custom Cabinet retains its own CI,
  dependency lockfile and historical package version.

The selected Upstream Bot is `v5.3.0` /
`64beb370e6d69b23d3b651f91033f3b72e9e1f56`.
See [local verification scope](COMPATIBILITY.md#local-v1830-adaptation--2026-11-20).
[Cabinet diff](https://github.com/BEDOLAGA-DEV/bedolaga-cabinet/compare/72f80bad714d63213c6a91e12a55c6523e86026c...9e42f02ce562636a18cb18ab093ba6d9af219287).

## Current frontend-only continuation — 2026-10-15

Owner fixed the working-baseline scope in AGENTS/CONTEXT: Custom Cabinet and its
connection to the existing Upstream Bot API. Owner later skipped current real
Telegram/device checks: **SKIPPED_OWNER_ACCEPTED**, not PASS. Frontend is ready
for release preparation; clean exact source/CI/publication/new Bundle gates remain.
Earlier broad S9 remaining lists
retain history and are not a request to reopen backend acceptance testing.
Exact0aa20cd/284-file frontend is now ready on the public test address through
existing Caddy; HTTPS byte checks/public guest smoke PASS, API/managed runtime
preserved. The initial **FRONTEND_READY_WAITING_DEVICE** journal label is history,
not a new phone todo. Next is authorized release preparation, not backend suites.
[Current frontend state and rollback](docs/frontend-staging-20261015.md).

## Latest autonomous native follow-up — 2026-10-15

On the unchanged0aa20cd284-file artifact,8 new functional cases +1 setup PASS
against the genuine native HTTPS API: public legal language/fallback/cache,
inactive reminder CRUD/warm list, WS reconnect/unsaved input, owned recipient
preview and real15-minute access expiry/reopen/refresh. Native read-only Remnawave
connection200/connected. API declaration audit:349 literal/199 possible template/
one known unused wrapper/0 unresolved among549 calls against765 factory paths.
Full repository check now passes after formatting three historical JSON records
without value changes; original bytes archived,40 warnings/5 infos remain.
All new fixtures removed, independent postflight/native403 restore PASS. No
application/E2E/backend/Installer/site source change or closed-gate rerun. Current
financial/device/public-candidate conditions and full S9 remain PARTIAL/BLOCKED.
[Exact remainder matrix](docs/compatibility-evidence-v1801-bot-v5-remaining-20261015.md).

## Latest local ordinary unit follow-up — 2026-10-15

Ordinary `npm test` now passes1084 tests/176 files with the unchanged5s timeout.
Only `vitest.config.ts` adds a two-worker cap matching existing CI. One-variable
source-identical experiment: automatic concurrency/13 overlapping module intervals
gave1082 PASS/2 FAIL; two workers/default5s gave1084 PASS. Final ordinary command
passed without CLI overrides or diagnostic reporters. Build/both TS/scoped Biome
pass, all284 compiled files match the completed1146/35 browser artifact below;
no browser rerun. This closes the current local unit gap, not full S9/publication.
[Exact unit evidence](docs/compatibility-evidence-v1801-bot-v5-unit-default-20261015.md).

## Latest local compiled browser follow-up — 2026-10-15

The new284-file manifest
`0aa20cd0f035ec41fd4f0270a1b4e94f04a0bd03075d92e3493334728bd170d0`
passes the full local browser matrix:1146 PASS/35 conditional SKIP/0 FAIL, no
retries. A small loading-height fix in SubscriptionCardSkeleton/Dashboard followed
failing geometry tests; five old browser test contracts now match the compiled
artifact/current UI. Build/both TS/focused Biome pass;1084 unit pass with explicit
2 workers/10s. Ordinary npm test1076 PASS/8 FAIL in six unchanged files remains
NOT_PASS, not waived by the bounded run. Full S9/live/publication remain incomplete.
No backend/Installer/site/remote/merchant/publication/production changes.
[Exact final browser evidence](docs/compatibility-evidence-v1801-bot-v5-browser-matrix-20261015.md).
Older source/artifact claims below retain their dated historical scope.

## Local v1.80.1 frontend integration (2026-10-13)

Target Upstream Cabinet: `v1.80.1` / `a693d30ca6084b9a54b45a72294b99237841ef13`.
The tested selective adaptation was applied to this working tree at HEAD
`1169e3cb964caec9a9500ace89bbb53b7e5a89df`, preserving the existing owner's
changes and branch. The 67-file patch matches the isolated candidate exactly.
Here, npm test passed 176 files / 1084 tests; npm run build passed both
TypeScript configurations and compiled the exact previously browser-tested
artifact. All 284 output files match; the 398-case browser PASS with 14
configured skips is reused only because source/test/dependency and artifact
identities match. Frontend Biome passed with 0 errors; the full repository
check retains three unchanged historical JSON formatting errors.

This integration is uncommitted; full S9 and publication gates remain incomplete.
Bot `v5.0.0` / `5bda3c56f0afd9f4813e9c6fa48934948b05ebae` remains
subject to the remaining full live/publication requirements. Its native startup, HTTPS/proxy
and selected JWT/RBAC checks passed on the authorized disposable Ubuntu24.04
VPS; owned cleanup passed. See
[the targeted runtime proof](docs/compatibility-evidence-v1801-bot-v5-vps-runtime-20261013.md).
Subsequent [sandbox checks](docs/compatibility-evidence-v1801-bot-v5-sandbox-20261014.md),
[native same-version lifecycle](../installer/docs/bot-v5-pg15-lifecycle-20261014.md)
and [0127→0131 transition/rollback](../installer/docs/bot-v5-pg15-transition-20261014.md)
passed their recorded scopes. Both Installer runs used the published reference
Cabinet, not this uncommitted adaptation; publication evidence is not accepted.
The last transition VPS was left running with cleanup skipped at owner's request;
earlier cleanup proofs do not describe that later run. Full S9 remains PARTIAL.
An additional [34 native HTTPS role assertions](docs/compatibility-evidence-v1801-bot-v5-rbac-extended-20261014.md)
passed custom roles, multi-role union and expiry on that unchanged runtime;
only their new fixtures/temporary setting were removed. Full ABAC and the
remaining live/publication requirements are still incomplete.
The subsequent [native ABAC probe](docs/compatibility-evidence-v1801-bot-v5-abac-20261014.md)
matched29/31 HTTP expectations; expired/inactive role policies still deny access
and remain two confirmed OPEN limitations. The targeted policy gate failed;
no backend source change or full live compatibility claim.
The [first-local payment fixture](docs/compatibility-evidence-v1801-bot-v5-payment-race-20261014.md)
observed six confirmed concurrent native handlers with one5000-kopek credit and
one linked transaction. Two provider reads failed; the intended eight-success
profile is NOT_PASS, L-PAY-API-01 OPEN. A separate read-only SDK diagnostic does
not replace that run. Actual initial merchant/HTTPS concurrency remains unverified.
The [native auth recovery probe](docs/compatibility-evidence-v1801-bot-v5-auth-recovery-20261014.md)
matched 35/35 HTTPS expectations for refresh/logout/replay and selected401/403/422.
Only new fixture accounts/refresh rows and the temporary Email-auth DB flag were
removed; independent postflight preserved original core/refresh/config/images.
Refresh-only logout leaves unexpired access valid; no key rotation. This API-only
proof does not cover automatic compiled UI recovery or close existing OPEN limits.
The later [compiled browser recovery proof](docs/compatibility-evidence-v1801-bot-v5-browser-recovery-20261014.md)
fixes two frontend startup/return defects and passes seven native-API browser
stages/two mocked regressions on final284-file manifest
`024382a677dc952f64364425698eb8766260ebc5cdbb0360c1592170874c8df9`.
1084 unit tests pass with explicit2 workers/10s budget; default5s follow-up runs
timed out and are not declared PASS. Build/TS/focused Biome pass. Original398
cases are historical artifact evidence, not a full gate for the new snapshot.
Owned browser-stage fixtures/flag removed; postflight18:19:51 UTC preserved the
native parent. Backend, Installer source, site, publication and production unchanged.
The [canceled-payment state probe](docs/compatibility-evidence-v1801-bot-v5-payment-state-20261014.md)
then confirmed the earlier declined object canceled/unpaid with three new native
service authority/replay/missing-row recovery cases, no credit and no provider
write. Initial SDK read failed before fixture users/payments/stages and remains
NOT_PASS; read-only recovery allowed one unstarted run, L-PAY-API-01 OPEN.
Owned DB/containers removed, independent postflight18:56:24 UTC preserved the
parent; actual merchant HTTPS cancellation and wider payment gates unverified.
Source and completed frontend/Installer/role/earlier financial gates unchanged.
The [native callback HTTPS lab](docs/compatibility-evidence-v1801-bot-v5-callback-https-20261014.md)
passed14 TLS/HTTP assertions, including four concurrent canceled-authority
requests4×200/no credit. Real SDK lookups, test-only trusted forwarded source,
loopback TLS/native router; not merchant origin, public Caddy or full main.py.
Postflight20:11:59 UTC removed only lab resources and preserved the healthy
fresh-baseline parent/Caddy/UFW. Source/gates/publication unchanged, S9 PARTIAL.
Package metadata stays `1.79.0`.
Read [the transfer and source ledger](UPSTREAM_V1.80.1_SYNC_REPORT.md),
[PRD](docs/prd/bedolaga-v1.80.1-bot-v5.0.0.md) and
[ADR 0003](docs/adr/0003-adapt-upstream-v1.80.1-bot-v5.0.0.md).

Local Bot proof on 2026-10-13 passed fresh schema0131, unchanged migration
0127→0131, repeated startup migration, logical restore0127, actual Redis7
CacheService operations, 172 selected upstream tests (including three real
PostgreSQL cases) and six ASGI routes with real local JWT/auth/DB.
All1835 upstream tracked files and941 image application files stayed unchanged.
This is partial S9 evidence, not full main.py/Installer/merchant/Telegram proof.
See [the local runtime report](docs/compatibility-evidence-v1801-bot-v5-local-20261013.md).

## Previous verified integration

Custom Cabinet starts from Upstream Cabinet:
<https://github.com/BEDOLAGA-DEV/bedolaga-cabinet.git>.

- Upstream tag: `v1.79.0`
- Upstream Git SHA: `821c7b71823573a756de00418acb25118ede1c9c`
- Previous verified upstream tag/SHA: `v1.74.0` /
  `57810c7da24b5c142371ed83a6ad5e43a591d454`
- Original integration baseline: `v1.66.0` /
  `2192484b011068d8cb75c61a6aeaada1d06115aa`
- Integration verification: all 78 commits / 340 changed paths in
  `v1.74.0..v1.79.0` were classified. The receiving checkpoint is
  `80caeac6b756f208543a6c3f891877a4547c7d73` on branch
  `sync/upstream-v1.79.0`. The adapted source-gated working tree passed 158
  test files / 936 tests, type-check, production build, the affected Biome
  scope, `git diff --check` and a focused Farsi RTL browser check. Exact
  Upstream Bot `v4.15.0` / `877690a7039d1326b2c00eda3e297879b80c0678`
  passed its recorded contract and migration proof. The Custom Cabinet
  candidate is not committed or tagged yet. Release preparation aligned package
  metadata to `1.79.0`; no immutable Custom Cabinet tag, Release Bundle or
  production compatibility is claimed.
  Simple/Lite Mode and BSCHEKER/reachability remain intentionally absent from
  the Custom Cabinet frontend.

The exact range, per-commit decisions and verification evidence are recorded in
[`UPSTREAM_V1.79.0_SYNC_REPORT.md`](UPSTREAM_V1.79.0_SYNC_REPORT.md).

Future upstream synchronization must select and record another exact Git SHA.
The original copyright notice and AGPL terms remain intact in `LICENSE`.
