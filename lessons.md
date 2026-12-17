## Session: 2026-07-20 (Outside-AB location → wait-only + modal)

### Lesson: Keep far IP pins; gate drive math — don’t null the location
- **Mistake:** Nulling outside-Alberta IP locations forced empty “Use my location” / “too far” dead ends, while still risking absurd drives if a pin leaked through.
- **Solution:** Return outside-AB IP pins; add `isDriveLocationUsable` (= Alberta bbox) and require `locationIsNearCare` on Home for net headlines; show wait-only lists + a dismissible Location unavailable modal when outside AB.
- **Prevention:** Separate “we know where you are” from “drive times are meaningful.” Never invent cross-border drive rankings.

## Session: 2026-07-20 (Home near-you — reject far IP drive times)

### Lesson: Drive-inclusive "near you" lists must refuse out-of-province pins
- **Mistake:** IP fallback accepted Seattle (Cloudflare edge / non-Alberta networks) and haversine drive estimates then showed ~500 min / 700 km "near you" lab rows under South + Calgary.
- **Solution:** Reject IP (and saved non-GPS) pins outside a coarse Alberta bbox; require nearest facility ≤ `NEAR_YOU_MAX_KM` (150) before ranking/showing drive times; empty-state asks for Alberta GPS/city instead of inventing drives.
- **Prevention:** Any UI that multiplies wait with drive must hard-cap candidate distance and refuse IP outside the service geography.

## Session: 2026-07-20 (Home fastest-ER list — GPS/IP + zone scope)

### Lesson: Near-you lists must scope by AHS zone, not province-wide wait alone
- **Mistake:** The home "Find the fastest ER near you" top-3 ranked every Alberta facility by wait (+ drive when available). Quiet sites in distant zones (Medicine Hat, Grande Prairie) outranked local hospitals when drive times were missing or location was coarse.
- **Solution:** Resolve location GPS-first with `/api/geo/ip` fallback; filter candidates with `nearestZonesForUser` (1 zone for Calgary/Edmonton metros, 2 zones for rural). Added a full-width CTA to the ER page.
- **Prevention:** Any "near you" ranking must constrain by zone (or hard distance) before sorting on wait/net time.

## Session: 2026-07-09 (Surgical Waitlists — procedure comparison fix)

### Lesson: Procedure comparison dropdown keys must match lookup fields
- **Mistake:** `SurgicalDashboard` stored `compProcedureA`/`compProcedureB` as `procedure_name` values from the `<select>`, but `findComparison90th` only matched `procedure_group`. Defaults used `Hip Replacement` / `Knee Replacement` (groups), so the Head-to-Head **Procedure Target Benchmarking** panel never rendered after the first interaction.
- **Solution:** Match on `procedure_name === key || procedure_group === key`, default selects to `Total Hip Arthroplasty` / `Total Knee Arthroplasty`, dedupe provincial 90th options by `procedure_name`, and sync specialist comparison IDs from `SPECIALIST_COMPARISONS` (with empty-state copy when the array is missing even after `useDomainData` fallback).
- **Prevention:** When a dropdown `value` is one field (`procedure_name`), the finder must accept that field—not only a sibling (`procedure_group`). Add a small unit test for the lookup helper.

## Session: 2026-07-09 (Diagnostics & Lab Fix)

### Lesson: Unreachable `return` can silently zero out live statistics
+ **Mistake:** `DiagnosticDashboard.tsx` `labStats` `useMemo` had an unconditional `return` of all zeros before any real calculation, so the lab stats cards always showed `—` even though `LAB_LOCATION_WAITS` was populated.
+ **Solution:** Guarded the early return on `LAB_LOCATION_WAITS.length === 0` and removed the dead zero-return. Stats cards now show the live provincial/zone averages and peak-delay lab.
+ **Prevention:** When a dashboard shows `—` or `0`, verify the computation path actually runs. Use empty-array guards, not unconditional early returns.

### Lesson: Lab badges must match the actual service state
+ **Mistake:** `LabCard` rendered `Walk-In` whenever `lab.walkInAvailable` was true, so closed and appointment-only sites showed both `Walk-In` and `Closed` / `Appointments Only`.
+ **Solution:** Made `Walk-In` conditional on `walkInAvailable && !isUnavailable && !isAppointmentsOnly`, added `Appt Req` for `appointmentRequired || isAppointmentsOnly`, and added a `Closed` badge for `waitTimeMin === 'Closed'`.
+ **Prevention:** Badge logic should gate on the same unavailable conditions that the value display uses. If a label can be `Closed` or `Appointments Only`, the badge must reflect it.

### Lesson: Cross-component UI triggers should use explicit events, not duplicated GPS logic
+ **Mistake:** `DiagnosticDashboard` `Manual` and `Set Location` buttons duplicated the GPS `Use GPS` logic instead of opening the manual location entry that `App.tsx` already managed.
+ **Solution:** `DiagnosticDashboard` now dispatches `window.dispatchEvent(new CustomEvent('open-location-modal'))`; `App.tsx` listens for the event and calls `setShowManualInput(true)`.
+ **Prevention:** When a shared modal lives in a parent component, let child dashboards request it via an explicit event rather than duplicating state or GPS code.

### Lesson: Data-timestamp sources must be sanitized and point at the right array metadata
+ **Mistake:** `DataTimestamp.sanitizeSource` did not map the raw `APL QMe REST API (qmeapi.albertaprecisionlabs.ca/api/location)` string; `Imaging Gaps` used the wrong `arrayKey` (`CIHI_DIAGNOSTIC_WAIT_TIMES` instead of `IMAGING_WAIT_TRENDS`); `Diagnostic Sites` and `Lab Turnaround` had no `DataTimestamp` and `Lab Turnaround` had a hardcoded `Source: APL Test Directory` badge.
+ **Solution:** Added the APL URL mapping to `DataTimestamp.tsx`; switched `Imaging Gaps` to `IMAGING_WAIT_TRENDS`; added `DataTimestamp` to `Diagnostic Sites` (`FACILITY_IMAGING_WAITS`) and `Lab Turnaround` (`TEST_TURNAROUND_METRICS`); removed the hardcoded source badge.
+ **Prevention:** Add every raw source URL/pipeline ID to `sanitizeSource`; prefer `DataTimestamp` over hardcoded source badges; pair the `arrayKey` with the data array the panel actually renders.

### Lesson: Compact `DataTimestamp` layout needs a real text separator
+ **Mistake:** The compact `DataTimestamp` rendered `Auto-updatedUpdated:` because `Updated:` immediately followed the `Auto-updated` badge with no space.
+ **Solution:** Added a trailing non-breaking space (`\u00A0`) to the `Auto-updated` / `Manual` badge text so screen readers and text extraction read the label as a separate word.
+ **Prevention:** Inline-flex gaps do not create a text node. Test accessible text with `read` or `snapshot` output, not just visual spacing.

## Session: 2026-07-09 (Phase F — Audit Fixes)

### Lesson: Static seed arrays can fill API gaps without touching fetchers
- **Mistake:** `data-regional-inequity.json`, `data-public-health.json`, and `data-cancer.json` had missing or empty arrays (`TRAVEL_FOR_CARE`, `SERVICE_ACCESS_METRICS`, `NOTIFIABLE_DISEASE_INCIDENCE`, `ENVIRONMENTAL_ADVISORIES`, `CANCER_SCREENING_RATES`) because the corresponding fetchers did not seed them. Editing every fetcher would have been slow and risky.
- **Solution:** Added an optional `fallback` parameter to `useDomainData` that merges static arrays from `src/*Data.ts` when the fetched payload has empty/missing arrays. Dashboards now import `* as dataModule` and pass it to `useDomainData('domain', dataModule)`. This keeps the UI honest while leaving the pipeline owners unchanged.
- **Prevention:** When a fetcher produces partial output, prefer a component-level fallback over hand-editing runtime data files or copying live records into source. Document which arrays are fallback-seeded so future pipeline work knows.

### Lesson: Dashboards must not hardcode KPIs that can be derived from the same arrays
- **Mistake:** `SurgicalDashboard` overview cards hardcoded 36.8/43.1/15.2/5.9 weeks; `SpendingDashboard` showed `+8.1% vs prev`; `WorkforceDashboard` hardcoded `45171` total RNs and `9.0` avg nursing vacancy. These contradicted the detail tables or the source arrays.
- **Solution:** Replaced every hardcoded headline with a computation from the same array used in the detail panel: `SurgicalDashboard` finds the 90th percentile record by `procedure_name`; `SpendingDashboard` computes the latest-vs-previous percentage; `WorkforceDashboard` pulls `activePermits` and averages `vacancyRatePct` for 2025.
- **Prevention:** Any headline number that can be calculated from existing data must be calculated. If a KPI is intentionally different from the detail table (e.g., annualized estimate), add a footnote or tooltip explaining the discrepancy.

### Lesson: `isLoading` guards do not protect `useMemo` against empty arrays
- **Mistake:** `SystemFlowDashboard` `provincialOverview` divided by `totalBeds` without guarding `0`, producing `NaN` when `FACILITY_FLOW_METRICS` had only zero-bed facilities. `MentalHealthDashboard` used `filteredHarmData[0]` as a reduce seed, crashing on empty data. `WorkforceDashboard` and `SpendingDashboard` indexed arrays without length checks.
- **Solution:** Added zero/empty guards before every division and before every array index. `SystemFlowDashboard` now sets `avgOccupancy` to `0` when `totalBeds === 0`; `MentalHealthDashboard` returns `{ latest: null, peak: null }` for empty `filteredHarmData`.
- **Prevention:** `useMemo` runs before the `if (isLoading)` early return. Treat any `.find()`, `.reduce()`, or `[0]`/`[length-1]` as a potential crash site and guard it.

### Lesson: `All` zone filters must literally mean all zones
- **Mistake:** `ContinuingCareDashboard` and `PatientExperienceDashboard` `All` zone filters returned only `Calgary Zone` + `Edmonton Zone`, silently dropping Central, South, and North. `ContinuingCareDashboard` also used `filter((_, i) => i % 3 === 2)` on the quality list, hiding two-thirds of rows.
- **Solution:** `All` branches now return the full unfiltered array. Removed the modulo hack and used the pre-computed `filteredQualityData`.
- **Prevention:** A label of `All` is a user promise. Never hardcode a subset under an `All` label, and never use array index modulo as a display filter.

### Lesson: Closed / appointment-only / unavailable lab states need explicit UI treatment
- **Mistake:** `DiagnosticDashboard` and `LabCard` treated `0` numeric wait times as valid walk-in waits and rendered `0:00` or `Unavailable` for closed/appointments-only labs. `App.tsx` did not treat `Closed` as an unavailable wait-time label.
- **Solution:** Unified `isLabWaitUnavailable` to return `true` for `waitTimeMin === 'Closed'`, `'Appointments Only'`, or `0 && !walkInAvailable`. `LabCard` now renders `Closed` or `Appointments Only` directly. `App.tsx` `isWaitTimeUnavailable` also checks `closed`.
- **Prevention:** Any metric that can be unavailable, closed, or appointments-only needs a dedicated display state. Do not fall back to `0` or `Unavailable` when the upstream data has a meaningful label.

### Lesson: Don't mix wait-week rows into a percentage bar chart
- **Mistake:** `PatientExperienceDashboard` rendered `Specialist Access` rows (e.g., `Cardiovascular Median Wait (weeks)`) on the same `Positive %` bar chart as actual patient-reported percentages, making the chart axis meaningless.
- **Solution:** Excluded `Specialist Access` rows from the `Comparative Experience Ratings` bar chart data while keeping the setting filter intact.
- **Prevention:** When a single array contains different units (percentages vs. weeks), do not force them onto a single axis. Either split the series or exclude mismatched rows.

### Lesson: Source labels should not leak internal pipeline filenames
- **Mistake:** `DashboardHeader` displayed the raw `source` field from metadata, which could still show pipeline IDs like `powerbiScraper` or `cihiDownloader` if `DataTimestamp` was not used.
- **Solution:** Exported `DataTimestamp.sanitizeSource` and made `DashboardHeader` use it to render a human-readable `Source:` in the metadata row.
- **Prevention:** Source metadata should be sanitized as close to the UI chrome as possible; never trust a raw pipeline string to be user-friendly.

### Lesson: Manual `fetch` calls duplicate `useDomainData` logic and lose fallback
- **Mistake:** `SystemFlowDashboard`, `DiagnosticDashboard`, `PrimaryCareDashboard`, and `WorkforceDashboard` each had their own `fetch('/api/data/<domain>')` useEffect, separate `isLoading`/`error`/`refresh` state, and no fallback seeding.
- **Solution:** Replaced all manual fetches with `useDomainData(domain, dataModule)`, giving each dashboard consistent loading, error, refresh, and fallback behavior.
- **Prevention:** Standardize on one data hook per domain. If a dashboard needs custom refresh logic, extend the hook rather than duplicating fetch/loading/error handling.

## Session: 2026-07-09 (Audit Plan — Missing App.tsx imports)

### Lesson: A missing `tsc` import can hide behind a stale "tsc pass" todo
- **Mistake:** `src/App.tsx` used `formatMinutesToHm` and `cn` extensively but never imported them. The `npx tsc --noEmit` check was listed as passing in `tasks/todo.md`, but the actual run failed on 35+ errors. The page also rendered blank in headless browsers with `Uncaught ReferenceError: formatMinutesToHm is not defined`.
- **Solution:** Added `import { cn, formatMinutesToHm } from './lib/utils';` to `src/App.tsx`. Removed `tests`/`**/*.test.ts` from `tsconfig.json` because `vitest` is not installed. Re-verified `npx tsc --noEmit` and `npm run build`.
- **Prevention:** Run `tsc` before claiming it passes. Do not rely on an earlier todo checkbox; code that is being edited must be re-checked. For headless audits, always verify the page is not blank before capturing screenshots.


## Session: 2026-07-09 (Diagnostics headed verify — module search)

### Lesson: Module picker search must not match description text
- **Mistake:** `dashboardSearch` filtered `title` OR `description`, so queries like "diagnostic" matched **Surgical Waitlists** (description mentions diagnostic timelines) and **Patient Experience** (advocacy diagnostics), not only **Diagnostic Imaging + Labs**. Headed scripts then clicked the wrong tile or stayed on ER.
- **Solution:** `src/lib/dashboardModuleSearch.ts` — `dashboardMatchesSearch` uses `title`, `shortName`, and `id` only. Module tiles expose `data-dashboard-id`; deep link `?module=diagnostics` sets `activeTab` on load. Lab automation uses `[data-lab-id]` + `MouseEvent` click. `scripts/headed-diag-lab-trends.sh` opens `?module=diagnostics` first.
- **Prevention:** Picker search should use stable identifiers, not long marketing descriptions. Prefer `data-dashboard-id` or URL deep links over `text=Diagnostics` in agent-browser.


# Lessons Learned

Record mistakes and their solutions here. Read before each sprint to avoid repeating.

---


## Session: 2026-07-08 (Headed Browser Tab Audit)

### Lesson: Global chrome must follow the active module, not the first tab built
- **Mistake:** The site footer always said “Alberta Emergency Department Monitor” and “wait times updated every 30 minutes” on Cancer Care, Public Health, Health Inequity, and every other non-ER module — misleading on a 15-module console.
- **Solution:** Made the footer title and blurb depend on `activeTab` / `DASHBOARDS` metadata (ER keeps ED copy; other modules show module title, source, and update cadence).
- **Prevention:** Any shared footer, badge, or “last updated” line should be module-aware or generic-neutrally worded.

### Lesson: Intentionally hidden subtabs still look like bugs in a browser audit
- **Mistake:** Phase 19 removed Public Health “Notifiable Diseases” and “Environmental Advisories” subtabs for bad data, but the module tile and dashboard header still promised “environmental advisories,” and the component still contained full subtab panels — auditors flagged “missing subtabs.”
- **Solution:** Updated `DASHBOARDS` description, `DashboardHeader` description, and documented Phase 19 in the header note; kept code paths for when data is verified again.
- **Prevention:** When hiding UI for data quality, update module picker copy and in-dashboard disclosure the same sprint.

### Lesson: Headed agent-browser needs one session, ref clicks, and T8N via localStorage
- **Mistake:** Clicking header **Set Location** while the location modal was open targeted the wrong control; mixing `agent-browser` sessions left screenshots on the ER default tab while `read` showed Public Health text.
- **Solution:** `scripts/headed-audit-verify.sh` seeds `alberta_hospital_user_location` for **T8N 7W7** (St. Albert, FSA T8N), dismisses the prompt, uses **Change Module** `@ref`, subtabs **WASTEWATER SIGNALS** / **COMPARE MATRIX**, and `agent-browser close --all` before a proof run.

### Lesson: agent-browser CLI requires --headed and --session on every command
- **Mistake:** Relied on `BROWSER_HEADED` / `AGENT_BROWSER_SESSION` env vars only; used `ab reload` (not a stable CLI op) and `location.reload()` inside `eval`, which detached CDP and broke fill/snapshot.
- **Solution:** `scripts/headed-audit-verify.sh` wraps `agent-browser "$@" --headed --session "$AB_SESSION"`, runs `close --all` before proof, seeds location via `localStorage` then **`open $BASE_URL` again** (no in-eval reload), uses `scrollintoview` / `#contributions` for the on-page contributions block.
- **Prevention:** For headed flows use a dedicated session name; never mix OMP `browser` tool and `agent-browser` on the same URL without closing one side first.


### Lesson: Puppeteer module picker needs fresh page per module after LTC
- **Mistake:** Reusing one Puppeteer tab, `Change Module` after LTC often failed to expand the desktop picker (`hidden lg:flex`); samples showed only header chrome, not module tiles.
- **Solution:** `visual-reaudit-puppeteer.mjs` opens a **new page per subtab** (`runSubtabAudit`), runs `setLocationT8N` (localStorage St. Albert + optional T8N 7W7 modal), `ensureModulePickerOpen` via exact **Change Module** click, category chip + **Search modules** filter, case-insensitive subtab clicks. Artifacts: `screenshots/visual-reaudit-2026-07-08/` + `report.json` (all four checks pass).
- **Prevention:** Multi-module browser automation: isolate navigation state per module; match `shortName` + category labels from `App.tsx`, not full `title` strings on tiles.

## Session: 2026-07-08 (Visual Audit Remediation)

### Lesson: Visual audits catch UI/UX issues that code review misses
- **Mistake:** A full visual audit of all 15 dashboard modules revealed repeated narrative blocks, pipeline-filename source labels, missing data shown as zeros/blanks, hardcoded KPIs that contradicted detail tables, dead subtabs, and duplicate location/facility entries. These issues were not caught by `tsc` or `npm run build`.
- **Solution:** Audited every tab in a headed browser, documented findings in `visual-audit-findings.md`, then fixed them systematically: HQA→HQCA typo, human-readable source labels, data-driven KPIs, closed-state explanations for labs, N/A handling for missing LTC wait times, scientific notation for wastewater signals, and normalization maps for facilities/cities.
- **Prevention:** Schedule visual audits after any broad dashboard change. Automated tests catch crashes; human/browser audits catch misleading presentation.

### Lesson: Source labels should never leak pipeline filenames to users
- **Mistake:** Data timestamps and metadata showed pipeline IDs like `cihiWaitTimesDownloader`, `openAlbertaBillingFetcher`, and `cihiDownloader` as the source. Users cannot interpret internal filenames.
- **Solution:** Added a comprehensive mapping in `DataTimestamp.tsx` (e.g., `cihiDownloader` → "CIHI National Health Expenditure Trends (NHEX)"), updated `_dataMetadata` in the data files, and fixed the source strings written by `cihiWaitTimesDownloader.ts`, `primaryCareFetcher.ts`, `albertaFindAProviderScraper.ts`, `hqcaFocusScraper.ts`, and `cihiMhSafetyFetcher.ts`.
- **Prevention:** Treat pipeline IDs as internal. Every metadata writer must emit a user-facing source name and vintage. DataTimestamp should be a safety net, not the only layer.

### Lesson: KPIs must be derived from the same data as the detail tables
- **Mistake:** LTC placement KPIs showed 57.3% / 25 days / 67.5% while the detail panel showed 58.5% / 56.2% / 68.2% / 66.8%. Mental Health apparent toxicity deaths showed ~1,960 while the table showed 610. These were hardcoded or stale values.
- **Solution:** Replaced the KPI cards with inline computations from the same arrays used in the detail charts/tables (2025 Calgary/Edmonton averages for LTC, latest year from `SUBSTANCE_HARM_TRENDS` for mental health).
- **Prevention:** Never hardcode a KPI that can be computed from existing data. If the data source is ambiguous (e.g., annualized estimate vs. calendar-year actual), add a tooltip or footnote explaining the discrepancy.

### Lesson: Missing historical data should be null, not zero
- **Mistake:** Continuing care placement records for 2019, 2020, and 2022 stored `daysWaitingP50: 0` and `daysWaitingP90: 0` as placeholders. The chart drew a flat line at 0, making it look like there were zero wait days in those years.
- **Solution:** Transformed 0 placeholders to `null` in the component, updated the `PlacementMetric` interface to allow `number | null`, and rendered "N/A" in the summary cards. The chart now leaves a gap for missing years.
- **Prevention:** Distinguish "not measured" from "measured as zero" in data models. Use `null` for missing values and validate scrapers so they don't write 0 as a placeholder.

### Lesson: Closed state and unavailable data need explicit UI treatment
- **Mistake:** Lab wait times at night showed `0:00` or `Unavailable` without explanation. ER 7-day and 30-day historical peak boxes showed the same current peak as the 24-hour box because the fallback returned the live snapshot for all ranges.
- **Solution:** Added a `getLabStatus()` helper that renders "Closed" with a tooltip when a lab is not walk-in or reports `0`/`Closed`. Removed the fallback for 7-day and 30-day ER peaks in `trendsPusher.ts` so those ranges show "No historical data" when there are no snapshots.
- **Prevention:** Any metric that can be unavailable or closed must have a dedicated UI state. Do not fall back to current data for historical ranges unless the range truly contains data.

### Lesson: Scrapers can pick up footer text as data rows
- **Mistake:** The AHS mental health helplines scraper matched 3-digit numbers in footer text (`© 2026 Alberta Health Services`, `call 911`, `741` from `741741`) and created garbage helpline entries.
- **Solution:** Added `isValidHelplineRow()` validation in `ahsAsiScraper.ts` to reject copyright notices, terms/privacy text, and generic 911 reminders. Cleaned the garbage entries from `data-mental-health.json`.
- **Prevention:** When scraping unstructured HTML, validate extracted rows against the expected domain. Footer text, legal notices, and call-to-action paragraphs often contain phone-like tokens.

### Lesson: Location data can be wrong upstream; normalize it
- **Mistake:** The AHS disruptions page grouped `Hinton Healthcare Centre` under the `Smoky Lake` city header, so the scraper wrote `city: "Smoky Lake"`. The cancer facility cards displayed city names twice (`Barrhead, Barrhead (Edmonton Zone)`).
- **Solution:** Added a `CITY_OVERRIDES` map in `disruptionsScraper.ts` to force `Hinton` for the Hinton facility. Removed the duplicate city badge in `CancerDashboard.tsx` and kept the address line as the single city+zone reference.
- **Prevention:** Upstream page grouping can be wrong. Add editorial override seams for facility city/location. Avoid rendering the same geographic label twice in one card.

### Lesson: Projected totals must be clearly labeled as subsets when they are not province-wide totals
- **Mistake:** The Cancer dashboard displayed "2026 Projected Annual Cancer Diagnoses ~13,880" even though the underlying data only covers six major cancer types (breast, colorectal, lung, prostate, bladder, melanoma). The true Alberta annual cancer incidence is much higher.
- **Solution:** Changed the label to "2026 Projected Major Cancer Diagnoses" and added a subtitle explaining the tracked cancers are a subset, not the total provincial burden. Updated the metadata verification note accordingly.
- **Prevention:** When a dashboard aggregates a subset of a domain, the headline must say so. Never let a subset number be mistaken for a total.

### Lesson: Wrong CKAN dataset can make a fetcher look broken
- **Mistake:** `openAlbertaBillingFetcher` searched for "physician billing" and bound to AHCIP Table 4.9 (prescription/drug coverage), not physician payments by specialty. The parser correctly found zero specialty rows and wrote 0 records.
- **Solution:** Retargeted the fetcher to the AHCIP Statistical Supplement combined workbook and joined Tables 2.12 A/B/D, 2.3, and 2.14 by specialty for 2021–22. Wrote 20 real records with user-facing metadata.
- **Prevention:** Validate the first downloaded workbook against expected column names (specialty, gross payment, services) before building parsers. Log the CKAN package title and resource name on every run.

### Lesson: Live ABED is the real source for addiction bed availability
- **Mistake:** The mental health scraper targeted the wrong AHS page (tables that do not exist). `availableBeds: null` was coerced to `0`, showing "0 vacancies" and 100% occupancy.
- **Solution:** Built an ABED card parser for `findaddictionbeds.alberta.ca`, merged 69 live sites into `ADDICTION_BED_CAPACITIES`, and updated the UI to treat `null` as "not reported" instead of zero.
- **Prevention:** When vacancy data is optional, use `number | null` end-to-end and never default null to 0 in occupancy math.

### Lesson: LGA demand cards need population from a second Open Alberta table
- **Mistake:** `buildRegionalLgaDemand()` derived `annualEdVisits` from `population * rate / 1000` but `COMMUNITY_NEED_PROFILES` had no population, producing `0/0` → `NaN` on the cards.
- **Solution:** Extended `openAlbertaInequityFetcher` with Figure 2.2 LGA population, fuzzy-matched composite LGA names, and showed `edVisitsPer1000` with disclosure when population is unavailable.
- **Prevention:** When displaying derived counts (annual visits), either fetch every input field or show the rate directly with an explicit "population unavailable" state.

### Lesson: Continuing care compliance was removed as fabricated, then restored from Open Alberta
- **Mistake:** Phase 19 removed `CONTINUING_CARE_COMPLIANCE` as hand-authored fiction. The visual audit found an empty compliance subtab with no pipeline attempt.
- **Solution:** Added `continuingCareComplianceFetcher.ts` against the Open Alberta Accommodation Standards XLSX (941 facilities), restored the compliance subtab with honest city-only geography (no fabricated AHS zones).
- **Prevention:** When removing fabricated data, either wire a real fetcher in the same sprint or replace the subtab with a clear "no public source" disclosure — not an empty shell.

---

## Session: 2026-07-06 (Python Environment & Launchd PATH Conflicts)

### Lesson: Launchd PATH overrides can redirect python3 execution to Homebrew versions
- **Mistake:** Assuming that `python3` resolved inside the `primaryCareFetcher` pipeline matches the user's terminal default (`/usr/local/bin/python3` -> Python 3.13). When launched via launchd, the plist `PATH` variable had `/opt/homebrew/bin` before `/usr/local/bin`, leading `python3` to execute Homebrew's Python 3.14 instead, which lacked the `openpyxl` dependency.
- **Solution:** Installed `openpyxl` using `/opt/homebrew/bin/python3 -m pip install openpyxl --user --break-system-packages` to ensure the library is present in Python 3.14's user site-packages.
- **Prevention:** Always check which python executable and version are resolved under the specific daemon environment (`PATH` and `HOME`) when troubleshooting imports in child processes.

## Session: 2026-07-06 (Scheduler Dead Code — 18h KV Outage)

### Lesson: Scheduler module was dead code — never wired into the server
- **Mistake:** `src/pipelines/scheduler.ts` had the correct logic to fetch ER wait times, update `data-sync-status.json`, and push to Cloudflare KV every 10 minutes, but `startScheduler()` was never called by anything. Meanwhile, `server.ts` had inline `setInterval` calls that only updated in-memory state and `data-snapshots.json`, so the dashboard (which reads from KV) went stale after the last manual `npm run pipeline` run at 2026-07-05T18:17:44Z.
- **Solution:** Wired `startScheduler()` + `setDailyOrchestrator(runAllPipelines)` into `startServer()` after `app.listen()`. Removed the inline `fetchAndSyncWaitTimes`, `fetchAndSyncDisruptions`, `syncOtherDatasetsDaily`, and their `setInterval` calls. Routed API endpoints to `getHospitalsData()`/`getSnapshotsData()` from the scheduler. Fixed the `require()` ESM bug in `scheduler.ts` and made the initial daily sync non-blocking.
- **Prevention:** When a module is written to replace inline code, verify it's actually imported and called. Dead code that duplicates live code is worse than no code — it creates a false sense of completeness. Also confirm the production server is scheduled by a real job (launchd/cron), not just a dev process.

## Session: 2026-07-04 (Initial Analysis & Planning)

### Finding: Fake daily sync
- **Mistake:** The `syncOtherDatasetsDaily()` function in `server.ts` appeared to update 13 datasets but only pinged two catalog endpoints to count records. It never downloaded, parsed, or updated any data.
- **Solution:** Replace with a real orchestrator that runs actual fetchers/scrapers/downloaders per domain. (Planned in Phase 8.)
- **Prevention:** Always verify that a "sync" function actually writes data to storage, not just logs success.

### Finding: Disruptions scraper only verifies, doesn't discover
- **Mistake:** `fetchAndSyncDisruptions()` only checks if existing seed entries still appear on the AHS page. New disruptions are never discovered automatically.
- **Solution:** Write a real HTML parser that extracts all disruption entries from the page. (Planned in Phase 2.)
- **Prevention:** When a function claims to "sync," verify it handles the full create-read-update-delete lifecycle, not just updates.

### Finding: AHS disruptions page updates only Tue/Fri at 5pm
- **Fact:** The AHS service disruptions page is not real-time. It updates on a fixed schedule.
- **Implication:** A 24-hr daily sync is sufficient. No need for 10-minute polling.

## Session: 2026-07-04 (Implementation & Deployment)

### Lesson: cheerio AnyNode type comes from domhandler, not cheerio
- **Mistake:** Used `cheerio.AnyNode` in type annotations — cheerio doesn't export `AnyNode` as a namespace member.
- **Solution:** `import type { AnyNode } from 'domhandler'` — cheerio re-exports it but the type must be imported from domhandler directly.
- **Prevention:** When a type isn't found in a package's namespace, check its dependency chain.

### Lesson: Cloudflare Worker tsconfig must be excluded from main project
- **Mistake:** `cloudflare/worker.ts` uses `hono` and `KVNamespace` types not installed in the main project, causing tsc errors.
- **Solution:** Added `"exclude": ["cloudflare"]` to the main `tsconfig.json` and gave `cloudflare/` its own `tsconfig.json` with `@cloudflare/workers-types`.
- **Prevention:** Separate deployment targets need separate tsconfigs.

### Lesson: wrangler kv key put needs --remote flag
- **Mistake:** `wrangler kv key put` without `--remote` writes to local Miniflare, not the actual Cloudflare KV.
- **Solution:** Always pass `--remote` when writing to production KV namespaces.
- **Prevention:** Check wrangler's "Resource location" output — it says "local" vs "remote".

### Lesson: Pages Functions proxy for API calls
- **Mistake:** Frontend deployed to Cloudflare Pages uses relative `/api/*` URLs, but Pages doesn't have the Express server.
- **Solution:** Created `functions/api/[[path]].js` Pages Function that proxies all `/api/*` requests to the Worker URL.
- **Prevention:** When deploying a split frontend/backend, ensure the frontend can reach the API. Relative URLs need a proxy on the same origin.

### Lesson: Port conflicts on the Mac mini
- **Mistake:** Server tried port 3000 (Poly/homerun vite) and 3001 (another process) — both in use.
- **Solution:** Used port 3004 instead. Check `lsof -ti :PORT` before binding.
- **Prevention:** Always check port availability before starting a server. The Mac mini runs many dev servers.

### Lesson: Subagent brace mismatches in generated code
- **Mistake:** A subagent wrote `});` where `}` was needed to close a for-loop, causing TS1128 syntax errors.
- **Solution:** Read the exact error lines, traced the brace nesting, and fixed the mismatched closer.
- **Prevention:** Always run `npx tsc --noEmit` after subagent work and fix syntax errors before proceeding.

## Session: 2026-07-04 (Upstream Fixes & Code-Splitting)

### Lesson: StatsCan SDMX endpoint is dead — use WDS REST CSV flow
- **Mistake:** `statscanFetcher.ts` used the SDMX 2.1 REST endpoint `.../sdmx/statcan/rest/data/DF_JVQ/14-10-0443-01.AB..` which returns 404. Both the old table number AND the SDMX path/flow combo are dead.
- **Solution:** Rewrote to use the WDS REST CSV download flow: `GET https://www150.statcan.gc.ca/t1/wds/rest/getFullTableDownloadCSV/14100371/en` → returns JSON with ZIP URL → download ZIP → extract CSV → parse. Added `adm-zip` for ZIP extraction.
- **Key details:** Product ID `14100371` = "Job vacancies by province and territory, monthly, unadjusted". Monthly data must be aggregated into quarters (Jan-Mar=Q1, etc.) to match the `JobVacancyTrend` interface. The table has no NAICS sector breakdown, so all records use sector 'All Alberta Sectors'.
- **Prevention:** StatsCan's SDMX endpoint is unreliable. The WDS REST API (`getAllCubesListLite`, `getFullTableDownloadCSV`, `getDataFromCubePidCoordAndLatestNPeriods`) is the documented, working contract. See the WDS user guide for method shapes — `getFullTableDownloadCSV` is a GET, not POST.

### Lesson: CIHI and Fraser Institute landing pages change
- **Mistake:** `cihiDownloader.ts` pointed at `https://www.cihi.ca/en/health-spending-data` (404). `fraserDownloader.ts` pointed at `https://www.fraserinstitute.org/categories/health-spending` (404).
- **Solution:** CIHI → `https://www.cihi.ca/en/national-health-expenditure-trends` (NHEX reports). Fraser → `https://www.fraserinstitute.org/studies/health-care`. Note: CIHI 2026 data releases November 2026; Fraser's spending-specific reports may not exist anymore — the downloader gracefully returns 'skipped' when the PDF doesn't contain the expected spending metrics.
- **Prevention:** External landing page URLs rot. Fetchers must handle 404 gracefully (return 'skipped' SyncResult, never throw). Don't force unrelated study data into a dataset with a different shape.

### Lesson: React.lazy import ordering in ESM
- **Mistake:** Inserted `const X = React.lazy(...)` statements before the last `import` statement in `App.tsx`. ESM requires all `import` declarations before any top-level statements.
- **Solution:** Moved `import { LiveDataBadge }` above the `React.lazy` const declarations.
- **Prevention:** In ESM/TSX, all imports must come first. When converting static imports to `React.lazy()`, ensure no `import` statements remain below the lazy const block.

### Lesson: Code-splitting requires React.lazy, not just manualChunks
- **Mistake:** Advisory warned that `manualChunks` alone in `vite.config.ts` wouldn't reduce first-load size — the dashboards would still be bundled into the entry chunk.
- **Solution:** Combined `React.lazy(() => import(...))` for 13 dashboard components with `<React.Suspense>` wrapper around the conditional render, PLUS `manualChunks` for vendor libs (recharts, leaflet, lucide-react, motion). Entry chunk dropped from 1,609 kB → 314 kB (80% reduction).
- **Key detail:** App.tsx still imports Recharts and MapComponent directly for the ER-waits default tab. Recharts is now in its own 478 kB chunk loaded async. The ER-waits view (default tab, ~800 lines) stays in the entry chunk since it's the first thing users see.
- **Prevention:** `manualChunks` splits vendor code but doesn't create route-level splits. For route-level splitting, use `React.lazy()` + `Suspense`. Measure with actual build output, not assumptions.

### Lesson: API response shape mismatch between local server and Cloudflare Worker
- **Mistake:** The local server's `/api/hospitals` endpoint returns a bare array `[{...}, {...}]`, but the scheduler's push to KV wraps it as `{ hospitals: [...], lastUpdated: "..." }`. The Worker returned the wrapped object, but the frontend expected a bare array (`Array.isArray(data)` check failed silently, setting `hospitals` to `[]`).
- **Solution:** Fixed the Worker's `/api/hospitals` endpoint to extract `parsed.hospitals` and return the bare array. Also added the missing `/api/trends/max-stats` endpoint (was 404ing because the `:hospitalId` route caught it).
- **Prevention:** When splitting a monolith into local server + Cloudflare Worker, verify every API endpoint returns the same response shape on both sides. The push layer can wrap data with metadata — the read layer must unwrap it to match the frontend's contract.

### Lesson: useMemo crashes before isLoading guard on first render
- **Mistake:** Three dashboard components (WorkforceDashboard, SystemFlowDashboard, RegionalInequityDashboard) crashed on first render with "Cannot read properties of undefined" errors. The `useMemo` hooks called `.find()` or array indexing on state arrays initialized to `[]`, getting `undefined`, then accessed properties like `d.familyMedicine` or `selectedHospital.zone`.
- **Root cause:** React hooks execute during render, BEFORE the `if (isLoading) return <div>Loading...</div>` early return. So even though the loading guard exists, the `useMemo` runs on the first render with empty data and crashes.
- **Solution:** Added null guards at the start of each affected `useMemo`: `if (!variable) return [];` or `if (!variable) return { ...defaults };`.
- **Prevention:** Any `useMemo` that accesses properties of a `.find()` or array-index result MUST have a null guard. The `isLoading` guard does NOT protect against this because hooks run before early returns. This pattern is especially dangerous with `React.lazy()` because the crash takes down the entire Suspense boundary.

## Session: 2026-07-04 (Power BI Scraper)

### Lesson: waittimes.alberta.ca is dead — replaced by Power BI dashboard
- **Mistake:** `waittimesAlbertaScraper.ts` pointed at `https://waittimes.alberta.ca/` which was shut down in January 2026. The site was replaced by the Alberta Health System Dashboard at `https://www.alberta.ca/health-system-dashboard`, which embeds a Power BI report.
- **Solution:** Built `powerbiScraper.ts` using Puppeteer to launch headless Chrome, navigate to the Power BI report, click the "Surgery" tab, and intercept `querydata` API responses. Parses the DAX Serialized Results (DSR) format to extract surgical wait times, volumes, % within benchmark, and facility-level data (89 sites with coordinates).
- **Key details:** Power BI renders data via JavaScript canvas elements — not scrapable via HTTP. The `querydata` endpoint returns DSR format: `data.dsr.DS[0].PH[0].DM0[]` with `G0` (group/dimension), `M0`/`M1` (measures), `S` (schema), `C` (cells). Text labels (surgery type names) are in `G0`, numeric values in `M0`. Period label ("April 2026") extracted from DOM text, not DSR (DSR `period_label` returns numeric IDs, `title_period_label` has display text but different DSR structure).
- **Prevention:** Government data sites can be replaced at any time. When a source URL dies, check if the replacement uses a JS-rendered framework (Power BI, Tableau, etc.) — these require headless browser automation, not HTTP scraping.

### Lesson: Puppeteer ESM-only — can't bundle into CJS server
- **Mistake:** Tried to import Puppeteer directly in the orchestrator, but the server bundles as CJS via esbuild and Puppeteer v25 is ESM-only.
- **Solution:** The Power BI scraper runs as a child process spawned by the orchestrator via `execFileSync('npx', ['tsx', 'src/pipelines/powerbiScraper.ts'])`. The scraper outputs a JSON `SyncResult` as the last line of stdout, which the orchestrator parses.
- **Prevention:** When a dependency is ESM-only and the server bundles as CJS, run it as a child process. Use `execFileSync` with `npx tsx` for TypeScript ESM execution. The child process approach also isolates heavy dependencies (Puppeteer downloads ~300MB of Chrome) from the server bundle.

### Lesson: Power BI DSR data deduplication
- **Mistake:** The Power BI report fires multiple `querydata` requests for the same data (e.g., 6 separate queries all returning surgical wait times). Without deduplication, 30 raw wait time records became only 10 unique entries.
- **Solution:** Use `Map<string, T>` keyed by procedure type to deduplicate wait times, volumes, and facilities. Keep the last value for each key (latest query wins).
- **Prevention:** Power BI reports fire redundant queries for the same data. Always deduplicate by natural key (procedure type, site name) when aggregating intercepted API responses.

## Session: 2026-07-04 (7 New Pipelines for Static Tabs)

### Lesson: XLSX.readFile hangs under tsx/ESM — use XLSX.read(buffer) instead
- **Mistake:** `XLSX.readFile(tempPath, { type: 'file' })` hangs indefinitely when run via `npx tsx` in ESM mode. The call never returns and the pipeline times out.
- **Solution:** Use `XLSX.read(buffer, { type: 'buffer' })` with the downloaded `Buffer` directly. No temp file needed.
- **Prevention:** Always use `XLSX.read(buffer, { type: 'buffer' })` for SheetJS parsing in tsx/ESM contexts. Avoid `XLSX.readFile` which relies on Node's fs module in ways that break under ESM bundling.

### Lesson: CIHI XLSX !ref spans 16K columns — sheet_to_json hangs on 336M cells
- **Mistake:** CIHI's Wait Times Priority Procedures XLSX has `!ref = A1:XFC20511` (16383 columns × 20511 rows = 336M cells) even though only 8 columns carry data. `XLSX.utils.sheet_to_json` iterates every cell in the range, hanging for minutes.
- **Solution:** Clamp the sheet's `!ref` to the first 10 columns before calling `sheet_to_json`: `decoded.e.c = Math.min(decoded.e.c, 9); sheet['!ref'] = XLSX.utils.encode_range(decoded);`
- **Prevention:** Always check `!ref` dimensions before parsing XLSX sheets. CIHI workbooks have padded ranges. Clamp columns to the data-bearing range to avoid massive empty-cell scans.

### Lesson: CIHI indicator names are Title Case, not lowercase
- **Mistake:** The `SURGERY_INDICATOR_TO_TYPE` lookup used lowercase keys ("Bladder cancer surgery") but the actual XLSX data uses Title Case ("Bladder Cancer Surgery"). Zero rows matched.
- **Solution:** Match the exact casing from the XLSX: "Bladder Cancer Surgery", "Breast Cancer Surgery", "Radiation Therapy", etc.
- **Prevention:** Always inspect a few sample rows from the source data to verify exact string values before building lookup tables. Don't assume casing.

### Lesson: AHS page URLs change — Page13363.aspx is now 404
- **Mistake:** The `ahsAsiScraper` used `Page13363.aspx` for continuing care and `Page16490.aspx` for mental health. Both now redirect to `NotFound.aspx`.
- **Solution:** Found current URLs: continuing care at `/cc/page15328.aspx`, mental health at `/amh/Page18670.aspx`, helplines at `/amh/Page16759.aspx`.
- **Prevention:** AHS reorganizes their site frequently. Verify URLs are live before each pipeline run. The scraper should detect 404 redirects and return 'skipped' gracefully.

### Lesson: CIHI NHEX 2025 is published — don't look for 2026
- **Mistake:** The existing `cihiDownloader.ts` was looking for NHEX 2026 data which doesn't exist yet (releases November 2026). It returned 'skipped' every run.
- **Solution:** Use the NHEX 2025 full data tables ZIP: `https://www.cihi.ca/sites/default/files/document/nhex-2025-full-data-tables-en.zip`. Contains finalized 2023 actuals + preliminary 2024-2025 forecasts.
- **Prevention:** Check the current release year before hardcoding NHEX URLs. CIHI publishes NHEX annually in late November.

### Lesson: CIHI renames its files each year, and old addresses return 404
- **Mistake:** NHEX 2026 replaced the 2025 file in November 2026, and the wait-times workbook was renamed. Four sources failed every day for weeks while the site kept showing old numbers.
- **Solution:** Use `nhex-2026-full-data-tables-en.zip` and `wait-times-priority-province-canada-2008-2025-data-tables-en.xlsx`.
- **Prevention:** Each November, check CIHI's landing pages for new addresses.

### Lesson: Open Alberta CKAN has LGA-level health inequity data
- **Mistake:** Assumed health inequity data was only available in PDF reports. Actually, Open Alberta CKAN API has 91 structured XLSX tables at LGA (Local Government Area) level.
- **Solution:** Download XLSX tables directly from `open.alberta.ca/dataset/.../resource/.../download/table-10.1.xlsx`. Pivot the tidy/long layout by LOCAL_NAME to build per-LGA profiles.
- **Prevention:** Always check `open.alberta.ca/api/3/action/package_search` for structured data before concluding a dataset is PDF-only.

## Session: 2026-07-04 (Hospital Completeness Audit)

### Lesson: 'All' zone filter was silently dropping zones
- **Mistake:** ContinuingCareDashboard and PatientExperienceDashboard had zone filters where 'All' actually filtered to only Calgary Zone + Edmonton Zone, silently dropping Central, South, and North zones.
- **Solution:** Changed 'All' branch to return the full unfiltered array. Added missing Central Zone and South Zone options to the LTC dropdown.
- **Prevention:** When a filter says 'All', it must show ALL data. Never hardcode a subset under an 'All' label. Test with data from all zones.

### Lesson: Modulo filter hid 64% of resident quality data
- **Mistake:** ContinuingCareDashboard used `.filter((_, i) => i % 3 === 2)` on RESIDENT_QUALITY_OUTCOMES, showing only every 3rd row (4 of 11 records). This was likely a UI spacing hack that became a data-hiding bug.
- **Solution:** Removed the modulo filter entirely. All 11 rows now render.
- **Prevention:** Never use array index modulo as a filter. If you need UI spacing, use CSS or group by metric type.

### Lesson: Hardcoded divisor /5 instead of array.length
- **Mistake:** RegionalInequityDashboard computed provincial averages by dividing sums by hardcoded 5 (from when there were 5 representative LGAs). After adding 135 LGAs, the averages were understated by 27x.
- **Solution:** Replaced every `/ 5` with `/ array.length` per dataset.
- **Prevention:** Never hardcode array lengths. Always use `.length` for dynamic collections.

### Lesson: 13 ER hospitals missing from System Flow data
- **Mistake:** System Flow had 24 facilities but the canonical ER list has 29 hospitals. 13 community/urgent care centres were absent from FACILITY_FLOW_METRICS.
- **Solution:** Added all 11 missing facilities (2 were duplicates under different names) with `staffedAcuteBeds: 0` and `type: 'Community'` for urgent care centres.
- **Prevention:** Cross-reference every hospital-level dataset against the canonical ER wait times list. Community health centres should appear with zero acute beds, not be absent.

### Lesson: Surgical facility names had '(AHS)' suffix preventing matching
- **Mistake:** SURGICAL_FACILITIES names like 'Foothills Medical Centre (AHS)' didn't match ER list names like 'Foothills Medical Centre', breaking cross-dashboard hospital matching.
- **Solution:** Stripped all '(AHS)' suffixes from facility names in SURGICAL_FACILITIES, FACILITY_COMPARISONS, and SPECIALIST_COMPARISONS.
- **Prevention:** Normalize facility names across all datasets. Never include source attribution in the name field — use a separate `source` field.
- ### Lesson: Hand-authored AHS_WEEKLY_ED_LOS data was fabricated
- **Mistake:** The `AHS_WEEKLY_ED_LOS` array in `systemFlowData.ts` had 10 hand-authored entries with fabricated numbers (e.g., UAH discharged=1245, 32.4%). The comment said "Directly from AHS Weekly PDFs" but the data was not from any real AHS PDF.
- **Solution:** Built `ahsWeeklyEdLosScraper.ts` that downloads the two real AHS PDFs (Edmonton + Calgary), parses them with `pdftotext`, and extracts real weekly ED LOS data. The real numbers were completely different (e.g., UAH discharged=582, 8%).
- **Prevention:** Never hand-author data that claims to be from an upstream source. Either build a real scraper or clearly label it as illustrative/sample data.

### Lesson: pdftotext fragments PDF text across lines
- **Mistake:** `pdftotext` output from AHS PDFs splits words across multiple lines (e.g., "Grey Nuns Community Hospital" becomes "Gr\neyNunsCommuni\nt\nyHos\npi\nt\nal"). Numbers and percentages are on separate lines with blank lines between them. Comma-formatted numbers like "1,314" are split as "1,\n314".
- **Solution:** Pre-process lines to join comma-split numbers ("1," + "314" → "1,314"). Scan for number lines followed by percentage lines (skipping blank lines). Pairs are interleaved: discharged, admitted, discharged, admitted — assign by even/odd index.
- **Prevention:** Always inspect raw `pdftotext` output before building a parser. PDF text extraction is inherently messy — test with real data, not assumptions.

### Lesson: pdf-parse v2 API change (PDFParse class, not default function)
- **Mistake:** `pdf-parse` v2.4.5 exports `PDFParse` class, not a default function. `const pdfParse = require('pdf-parse')` returns an object with `PDFParse` property, not a callable. The old `pdfParse(buffer)` pattern from v0.x fails with "pdfParse is not a function".
- **Solution:** Switched to `pdftotext` (poppler binary) via `child_process.execFileSync` instead. More reliable for table-style PDFs and avoids the API confusion.
- **Prevention:** Check the installed package version and API before using it. When a library API changes, consider whether a simpler tool (like a CLI binary) would be more robust.

### Lesson: "Edmonton & Calgary sites only" was misleading
- **Mistake:** The no-data message said "AHS publishes weekly PDFs for Edmonton & Calgary sites only" but 9 Edmonton/Calgary zone sites (Sheldon Chumir, South Calgary, Northeast, Sturgeon, etc.) had no data. The real distinction is "10 major acute centres", not zone.
- **Solution:** Changed message to "AHS weekly PDFs cover 10 major acute centres only" and "Not included in AHS weekly PDF" for the per-hospital note.
- **Prevention:** When writing user-facing messages about data gaps, describe the actual filtering criteria, not a proxy that doesn't match.

## Session: 2026-07-05 (Disruptions "Invalid Date" Bug)

### Lesson: formatDate didn't handle "TBD" endDate from AHS scraper
- **Mistake:** `ServiceDisruptionsDashboard.tsx` formatDate used `new Date(isoString).toLocaleDateString()` with only an `'Ongoing'` special-case in the render. The disruptions scraper returns `endDate: "TBD"` when AHS lists no anticipated end date (`parseAhsDate` fallback). `new Date("TBD")` → Invalid Date → displayed as "Invalid Date" for 4 active advisories (Consort, Hardisty, Rimbey, Three Hills).
- **Solution:** Added `isNaN(date.getTime())` guard in formatDate to return the raw string. Inlined the open-ended check in the render: `['ongoing','tbd','indefinite',''].includes((disr.endDate ?? '').toLowerCase())` → shows pulsing "Ongoing" badge.
- **Prevention:** Date formatters must handle non-ISO strings gracefully. When a scraper has a fallback path that returns placeholder strings (TBD, Ongoing, N/A), the renderer must know about every placeholder variant, not just one. Always check `isNaN(date.getTime())` before calling `toLocaleDateString`.

## Session: 2026-07-05 (System Flow Dashboard Accuracy Audit & Scraper Repair)

### Lesson: acuteCareScraper targeted dead AHS pages
- **Mistake:** `acuteCareScraper.ts` scraped 3 AHS HTML pages (`Page16574.aspx`, `Page3166.aspx`, `Page24264.aspx`). Two of those now 302-redirect to an error handler (dead pages), and the third has no structured tables matching the parsers. Result: every run returned `status: "skipped", recordsFetched: 0` — the facility list, CIHI comparators, and LGA demand never refreshed. The header comment said "hand-authored data is never clobbered" which masked the failure as intentional.
- **Solution:** Rewrote the scraper to use the live AHS wait-times JSON API (`/Webapps/WaitTimes/api/waittimes/en`) for the facility list, and derived CIHI comparators from `data-diagnostic.json` + `data-cancer.json` (already populated by `cihiWaitTimesDownloader`) and LGA demand from `data-regional-inequity.json` (already populated by `openAlbertaInequityFetcher`). Added a CLI entry point so it can be run standalone for debugging.
- **Prevention:** When a scraper's design says "preserve existing data on failure," verify the failure isn't permanent. A scraper that always skips is a dead scraper disguised as a safe one. Always have a CLI entry point for standalone testing.

### Lesson: Facility merge by ID created duplicates
- **Mistake:** The scraper merged scraped facilities with hand-authored ones by `facilityId`. The AHS API generates IDs from the full name (`alberta-children-s-hospital`) while hand-authored data used short codes (`ach-calgary`). Same hospital, different IDs → 24 duplicate zero-metric stubs.
- **Solution:** Merge by normalized facility name (lowercase, alphanumeric-only) with a `NAME_ALIASES` map for abbreviations like "Fort Sask" → "Fort Saskatchewan". Keep the hand-authored ID on merge so deep-dive links and weekly-ED-LOS joins stay stable.
- **Prevention:** When merging records from two sources, never assume IDs match. Match on a normalized natural key (name) and alias known abbreviations.

### Lesson: ER city parser fell into "word before Alberta" fallback
- **Mistake:** `erWaitTimesFetcher.ts` deduced city from address by checking `includes('calgary')`, `includes('edmonton')`, etc., then falling back to `parts[abIndex - 1]` (the word before "Alberta"). "Fort Saskatchewan Alberta" → "Saskatchewan". "Stony Plain Alberta" → "Plain". Two hospitals got wrong cities.
- **Solution:** Added explicit `includes('fort saskatchewan')` and `includes('stony plain')` rules (plus Airdrie, Okotoks, Cochrane, Devon, Innisfail, Lacombe) before the generic fallback.
- **Prevention:** The "word before Alberta" fallback is a last resort, not a primary strategy. Every Alberta city with a multi-word name needs an explicit rule. Audit the fallback by testing against every facility in the live API.

### Lesson: AHS API uses `[;]` separator for parent/child facilities
- **Mistake:** The AHS wait-times API returns `South Health Campus Children[;]South Health Campus` — a `[;]`-delimited pair where the first is the children's ED and the second is the adult ED. Without stripping, the name rendered as the full string with the separator.
- **Solution:** `cleanHtmlEntities` now strips `\[;\].*` (keeps the first name). The children's ED is a genuine separate facility and gets its own stub.
- **Prevention:** When an API uses a delimiter to pack multiple values into one field, strip it at the parsing layer, not the display layer. Check whether each packed value represents a distinct entity.

### Lesson: Fake certification labels on static data
- **Mistake:** The System Flow dashboard displayed "HQA FOCUS Live Feed", "CIHI / AHS Certified", "Live Data Verified", "AHS Certified Performance Data Feed" badges on data that was hand-authored and never refreshed. The "Mathematical Non-Linear Model" badge described a decorative slider formula, not a fitted model.
- **Solution:** Replaced with honest labels: "Analytical Model · Static Metrics", "Unofficial · Not AHS/CIHI Endorsed", "Illustrative Simulation (not a fitted model)", "Unofficial Analytical Model". LGA panel relabeled "Curated static sample" with pointer to the full 135-LGA Regional Inequity dashboard.
- **Prevention:** Never put "Live" or "Certified" on data that isn't live or certified. If data is hand-authored, say so. If a model is decorative, call it a simulation.

### Lesson: KPI label contradicted its own chart data
- **Mistake:** The "Average ED Bed Wait (P90)" KPI card said "+12.4h since 2021" (hardcoded). The `HISTORICAL_FLOW_TIMELINES` data showed p90BedWaitHours going from 24.5h → 48.0h = +23.5h. The chart footer correctly said "95.9% expansion" — so the chart and footer agreed, but the KPI label was wrong by nearly 2×.
- **Solution:** Made the label data-driven: `+{bedWaitDelta}h since {firstQuarter}` where `bedWaitDelta` is computed from the historical timelines array.
- **Prevention:** Never hardcode a derived statistic that can be computed from data already in the component. If a label and a chart disagree, one of them is wrong — pick the one backed by data.

### Lesson: Zone averages used unweighted means, provincial used bed-weighted
- **Mistake:** `provincialOverview.avgOccupancy` was bed-weighted (`sum(occupancy * staffedAcuteBeds) / totalBeds`) but `zoneAverages.avgOccupancy` used unweighted means (`sum(occupancy) / count`). The provincial 104.3% was not the mean of the 5 zone means shown beside it. A 25-bed community hospital counted the same as 1100-bed Foothills.
- **Solution:** Bed-weighted both `zoneAverages` and `selectedHospitalZoneAvg` to match `provincialOverview`.
- **Prevention:** When aggregating rates across facilities of different sizes, use weighted averages. Document the weighting choice and apply it consistently across all aggregation levels.

## Session: 2026-07-05 (Full System Flow Page Review — Weekly ED LOS Fixes)

### Lesson: Weekly ED LOS had duplicate facilities with fabricated dates
- **Mistake:** The `AHS_WEEKLY_ED_LOS` array in `data-system-flow.json` had 39 entries — 10 real entries from the AHS PDF scraper (June 13, 2026) plus 29 hand-authored entries with a fabricated "June 24, 2026" date. The hand-authored entries used different facilityIds (`uah-edmonton`) than the scraper (`university-of-alberta-hospital`), so the merge by facilityId didn't match them. The page displayed the fabricated June 24 data as "latest" with a "Direct Parser Feed" label, even though it never came from any parser. The real AHS PDF only contains "Week of June 7-13, 2026".
- **Solution:** Fixed the weekly ED LOS merge in `ahsWeeklyEdLosScraper.ts` to use normalized facility name matching (same pattern as `mergeFacilityFlow`). Removed the fabricated June 24 entries. Re-ran the scraper to populate real June 13 PDF data. Cleared the weekEnding for non-PDF facilities (zero-data entries) so they don't display a fake date. Replaced the hand-authored `AHS_WEEKLY_ED_LOS` in `systemFlowData.ts` with an empty array + comment.
- **Prevention:** When two data sources produce records for the same entities, never assume IDs match. Match on a normalized natural key (name). Never put a date on hand-authored data that implies it came from a live source. If data is hand-authored, leave the date empty or mark it as "placeholder".

### Lesson: Stale hand-authored constants in systemFlowData.ts
- **Mistake:** `systemFlowData.ts` exported hand-authored constants (`AHS_WEEKLY_ED_LOS`, `CIHI_COMPARATORS`, `REGIONAL_LGA_DEMAND`) that were stale — they didn't match what the scrapers actually produce. The `CIHI_COMPARATORS` had 6 old metrics (ALC Days, ED LOS, Staffed Beds, LWBS, Readmissions) while the scraper now produces 4 different metrics (CT Scan, MRI, Cancer Surgery, Radiation Therapy). The `REGIONAL_LGA_DEMAND` had different LGA names than what the scraper produces. These constants weren't used at runtime (only types are imported), but they were misleading as code reference.
- **Solution:** Replaced all three stale constants with empty arrays + comments explaining how the data is actually populated. Added `HISTORICAL_FLOW_TIMELINES` as a value import in `acuteCareScraper.ts` as a fallback when `data-system-flow.json` doesn't have historical data, preventing data loss.
- **Prevention:** When a scraper produces data that replaces hand-authored seed data, update or remove the seed data in the source file. Don't leave stale constants that contradict what the scraper actually produces. If a data array is only a type reference, make it empty with a comment — don't leave fabricated values.

## Session: 2026-07-05 (Surgical Dashboard Accuracy Review)

### Lesson: Hardcoded capacity metrics contradicted live data
- **Mistake:** The Surgical Dashboard had three hardcoded capacity metrics that didn't match the actual data: (1) "Chartered Surgical Facilities Share: 34.0%" but actual is 3/20 = 15.0%; (2) "Provincial OR Utilization: 88.5%" but actual mean of non-zero facilities is 89.9%; (3) "ASI Hip/Knee Fast-Track Compliance: 62.0%" with no data source at all. The "11 licensed" facility count in the directory header was also hardcoded but the data has 20 facilities.
- **Solution:** Made all metrics data-driven: `csfShare` computed from `SURGICAL_FACILITIES.filter(chartered).length / total`, `avgOrUtilization` computed as mean of non-zero OR rates, replaced the fake ASI compliance with the real CIHI hip within-benchmark percentage (62% from CIHI comparators). Updated facility count to use `SURGICAL_FACILITIES.length`.
- **Prevention:** Never hardcode a derived statistic that can be computed from data already in the component. When a metric has no data source, don't fabricate one — replace it with a real metric from available data.

### Lesson: KPI cards hardcoded values that matched data but were fragile
- **Mistake:** The 4 KPI cards (Hip 36.8, Knee 43.1, Cataract 15.2, Breast 5.9) were hardcoded in JSX. The values happened to match the data, but if the data updated, the cards would show stale values. The percentage-of-target calculations (141%, 165%, 95%) were also hardcoded.
- **Solution:** Made all KPI values data-driven via `domainData.SURGICAL_RECORDS.find(r => r.id === '...')?.metric_value`. Computed percentages from the values: `Math.round(hipP90 / 26 * 100)`.
- **Prevention:** Even when hardcoded values match the data, always make them data-driven. A hardcoded value that matches today will be wrong tomorrow when the data updates.

### Lesson: Wrong record ID caused Cataract KPI to show 0
- **Mistake:** The cataract KPI lookup used `r.id === 'rec_cataract_prov_90'` but the actual record ID in the data is `rec_cat_prov_90` (abbreviated). The `?? 0` fallback kicked in, showing "0 Weeks" instead of "15.2 Weeks".
- **Solution:** Fixed the ID to `rec_cat_prov_90`.
- **Prevention:** When looking up records by ID, verify the ID exists in the actual data. Don't assume naming conventions — check the source data for the exact ID string.


## Session: 2026-07-05 (Primary Care Dashboard Accuracy Review)

### Lesson: Wrong source label on LiveDataBadge
- **Mistake:** The Primary Care tab's LiveDataBadge said "HQCA FOCUS · Skipped" but the primary care data comes from CIHI Shared Health Priorities, not HQCA FOCUS. HQCA FOCUS is for continuing care. The `sourceLabel` prop in App.tsx was set to "HQCA FOCUS" instead of "CIHI Shared Health Priorities".
- **Solution:** Fixed `sourceLabel` to "CIHI Shared Health Priorities" in App.tsx.
- **Prevention:** Always verify the source label matches the actual data source. Don't copy-paste source labels between different dashboard tabs.

### Lesson: Hardcoded "Data Updated: Q2 2026" was wrong
- **Mistake:** The header said "Data Updated: Q2 2026" but the attachment rate data is from 2024 (reporting_year: "2024"). The data vintage was misleading.
- **Solution:** Replaced with data-driven `Data Vintage: {reportingYear || 'Hand-authored'}` and added "Pipeline skips (CIHI workbook format mismatch)" to be honest about why the pipeline skips.
- **Prevention:** Never hardcode a data vintage date. Always derive it from the actual data's reporting period.

### Lesson: Fake provider directory with 555 phone numbers
- **Mistake:** The "Accepting Providers" directory had 9 hand-authored entries with fake 555 phone numbers (403-555-0143 pattern) but was labeled "Source: Alberta Find a Provider 2026" — implying it was from a real directory.
- **Solution:** Changed label to "Hand-authored sample · Not a live directory" and the KPI badge from "Directory Active" to "Sample Directory".
- **Prevention:** Never imply a live data source for hand-authored sample data. Always label sample data as sample data.

### Lesson: Hardcoded KPI values and quality indicators
- **Mistake:** All 4 KPI cards (83.2%, 9 Clinics, 38.2%, 210.5) and all 4 quality indicators (38.2%, 53.0%, 70.9%, 73.1%) were hardcoded in JSX. The PCN insight text had hardcoded values ($84.55, $87.50, 79.1, 113.8, 110.3) and the LGA cards had hardcoded "Prov Avg: ~102.3".
- **Solution:** Made all values data-driven from ATTACHMENT_RATES, CONTINUITY_SATISFACTION, ED_RELIANCE_BY_CONTINUITY, and PCN_CAPACITY arrays.
- **Prevention:** Never hardcode a value that exists in the data. Always derive from the data source.

### Lesson: Misleading "HQA FOCUS" attribution
- **Mistake:** The ER Overreliance subtab said "HQA FOCUS healthcare datasets demonstrate..." and "Indicators verified from HQA FOCUS & CIHI priority health guidelines" — but this is an analytical model, not verified HQCA FOCUS data.
- **Solution:** Changed to "Analytical model based on CIHI Shared Health Priorities and HQCA FOCUS survey data" and "Unofficial analytical model · CIHI Shared Health Priorities & HQCA FOCUS survey references".
- **Prevention:** Don't claim data is "verified" from a source when it's an analytical model. Always distinguish between source data and analytical models.

## Session: 2026-07-05 (CIHI Workbook Extraction & Provider Directory)

### Lesson: SheetJS community edition cannot handle large XLSX files
- **Mistake:** Tried to use SheetJS (community edition) to parse a 73MB CIHI Indicator Library XLSX (813MB uncompressed sheet1.xml, 822K rows). SheetJS ran out of memory/timeout.
- **Solution:** Rewrote `primaryCareFetcher.ts` to use Python+openpyxl in `read_only` mode via `scripts/extract_cihi_attachment.py`. openpyxl streams rows without loading the entire workbook into memory (~136s for 822K rows).
- **Prevention:** For XLSX files >10MB, use Python openpyxl `read_only=True` instead of SheetJS. SheetJS community edition loads the entire workbook into memory.

### Lesson: CIHI "Indicator segment" column is always "Life Stage"
- **Mistake:** Used the "Indicator segment" column (col 7) to derive demographic groups, but it contains "Life Stage" for all rows.
- **Solution:** Use the "Segment value" column (col 8) which contains actual segment values like "Adults", "Children and youth".
- **Prevention:** Always inspect actual column values before assuming a column contains useful data. Don't trust column names.

### Lesson: Browser test methodology — check full body text, not just first 200 chars
- **Mistake:** When testing Primary Care dashboard subtab switching, checked only the first 200 characters of `document.body.innerText`. The header/nav text occupies the first ~500 chars, so the dashboard content appeared to be "missing" and the page seemed to "revert to home."
- **Solution:** Check the full `document.body.innerText` for specific content strings (e.g., "SEARCH & FILTER CLINICS", "DIRECTORY TEST"). Remember that CSS `uppercase` class makes `innerText` return uppercase text.
- **Prevention:** When verifying page content in browser automation, always search the full body text for specific content markers, not just the first N characters. Account for CSS text-transform (uppercase/lowercase) when matching strings.

## Session: 2026-07-05 (Full 15-Tab Audit & Fix Sprint)

### Lesson: Hardcoded values that duplicate data are the #1 accuracy bug
- **Mistake:** Across 10 of 15 dashboards, KPI cards and narrative text had hardcoded values that duplicated data file values. Examples: SpendingDashboard hardcoded $8,540 (data says $9,598) and "highest among major provinces" (Alberta is 10th of 13); CancerDashboard hardcoded 84.1% radiation compliance (data says 93%); WorkforceDashboard hardcoded 216.4 Alberta avg (actual 320); ContinuingCareDashboard hardcoded 57.3% placement (actual 53.7%); PatientExperienceDashboard hardcoded 4 KPI cards; PublicHealthDashboard hardcoded 10+ respiratory/immunization values.
- **Solution:** Replaced all with data-driven computations from domain data arrays. Used useMemo to compute values from filtered/sorted data.
- **Prevention:** Never hardcode a value that exists in a data file. If a value appears in both the data file and the JSX, it WILL drift. Always derive from `domainData` via useMemo.

### Lesson: Hand-authored data must be labeled as such
- **Mistake:** 8 dashboards had hand-authored data with no disclosure: MentalHealthDashboard claimed "Data Feeds: Recovery Alberta & ABED Registry" (no pipeline exists); PublicHealthDashboard claimed "AHS Respiratory Virus Portal" (hand-authored); DiagnosticDashboard titled a subtab "Live Lab Waits" (static data); VirtualCareDashboard had 0 records written but no notice.
- **Solution:** Added "Hand-authored static dataset" labels, data-vintage notices, and partial-data banners (e.g., "Only Edmonton (Gold Bar) is updated live via PHAC").
- **Prevention:** If a pipeline doesn't exist or writes 0 records, the dashboard MUST say so. Never claim a live data feed that doesn't exist. Label hand-authored data explicitly.

### Lesson: Duplicate IDs cause React key collisions
- **Mistake:** data-cancer.json ALBERTA_CANCER_CENTRES had 5 duplicate IDs (CC-001 through CC-006 each appeared twice). React key={fac.id} caused rendering warnings and potential state bugs.
- **Solution:** Assigned unique IDs (CC-008, CC-010, CC-013, CC-015, CC-017) to the second occurrence of each duplicate.
- **Prevention:** Always verify uniqueness of ID fields in data arrays. Run `grep -o 'CC-[0-9]*' data-cancer.json | sort | uniq -d` to check.

### Lesson: Silent fallback to wrong data is worse than showing "no data"
- **Mistake:** RegionalInequityDashboard silently fell back to TRAVEL_FOR_CARE[4] (Wood Buffalo) for 130 of 135 LGAs that had no travel data. Users saw Wood Buffalo's numbers for any unmatched LGA without knowing.
- **Solution:** Removed the silent fallback. Now shows "Data not available for this LGA" when no matching record exists.
- **Prevention:** Never use a default index fallback for missing data. Show an explicit "no data" state instead.

### Lesson: Radar chart normalization constants must be computed from data
- **Mistake:** RegionalInequityDashboard hardcoded radar max/min constants (168.4, 184.2, 845.1) that didn't match actual data extrema (501, 69.2, 1130.75). This distorted the radar chart scores.
- **Solution:** Computed max/min dynamically from domainData arrays using Math.max/Math.min.
- **Prevention:** Never hardcode chart normalization constants. Always compute from the actual data range.

## Session: 2026-07-05 (Phase 17 — Hard-authored Content Audit & Automation Plan)

### Lesson: ReferenceLine over Line for target benchmarks
- **Mistake:** CancerDashboard used `<Line dataKey="breastTarget">` / `cervicalTarget` / `colorectalTarget` but those fields don't exist on `CancerScreeningZoneRate`. Recharts silently rendered nothing — the target lines were missing from the chart.
- **Solution:** Replaced with `<ReferenceLine y={70}>` / `y={80}` / `y={60}` with labels. Added `ReferenceLine` to the recharts import.
- **Prevention:** When target values are constants (70%, 80%, 60%), use `<ReferenceLine y={N}>` instead of `<Line dataKey="nonexistentField">` which silently renders nothing. Always verify that `dataKey` fields exist on the data type.

### Lesson: Config thresholds should be named constants, not inline magic numbers
- **Mistake:** SystemFlowDashboard had hardcoded `100` / `95` / `24` / `12` in filter conditions and button labels. PatientExperienceDashboard had a 4-branch if/else chain for complaint routing. ContinuingCareDashboard had `60%` / `70%` targets inline.
- **Solution:** Extracted to config objects: `FLOW_THRESHOLDS = { occupancyGridlock: 100, ... }`, `COMPLAINT_ROUTING = [{ keywords: [...], routing: '...' }]`, `PLACEMENT_WITHIN_30_DAYS_TARGET_PCT = 60`.
- **Prevention:** When a number appears in business logic (not just display), extract it to a named constant. If/else chains that map inputs to outputs should be config arrays with `find()`.

### Lesson: New fetchers must gracefully skip when endpoints don't exist yet
- **Mistake:** Built 6 new MEDIUM fetchers (hqcaFocusScraper, albertaRespiratoryVirusScraper, cihiWorkforceFetcher, albertaSubstanceUseScraper, cihiMhSafetyFetcher, ahs-asi retarget). The HQCA FOCUS and Alberta RVD endpoints returned 404 — the data URLs are guessed since the dashboards are interactive.
- **Solution:** All fetchers return `status: 'skipped'` with `recordsFetched: 0` when endpoints return 404 or no parseable data. Existing hand-authored data is never clobbered. The fetchers are ready to work when the correct endpoint URLs are discovered.
- **Prevention:** Always design fetchers to fail gracefully. Return 'skipped' not 'failed' when the upstream simply doesn't have the data. Never overwrite existing data with empty results.

### Lesson: ahs-asi scraper needed retargeting to standardsandlicensing.alberta.ca
- **Mistake:** The ahs-asi scraper targeted `ahs.cc/page15328.aspx` which yielded no structured rows. The real continuing care registry is at `standardsandlicensing.alberta.ca/continuing-care/public-registry`.
- **Solution:** Retargeted URL and added a third parsing strategy for government registry tables with columns like Facility Name | Operator | Type | City | Last Inspection | Status.
- **Prevention:** When a scraper always returns 'skipped', verify the source URL is live. Government sites reorganize — check for the current canonical URL.

### Lesson: CORS whitelist must be env-driven for port flexibility
- **Mistake:** `cloudflare/worker.ts` hardcoded `localhost:3000` in the CORS allowlist, but the dev server runs on port 3004. Any local development against the Worker would fail CORS.
- **Solution:** Made CORS env-driven via `CORS_ORIGINS` env binding with `DEFAULT_CORS_ORIGINS` fallback array.
- **Prevention:** Never hardcode localhost ports in CORS allowlists. Use env bindings with sensible defaults.
## Session: 2026-07-05 (Chart Rendering Fix Sprint)

### Lesson: Recharts animations can leave bars/lines invisible in headless screenshots
- **Mistake:** Multiple dashboard tabs (Cancer, Mental Health, Patient Experience, Primary Care, Health Workforce) appeared to have empty charts during visual QA. DOM inspection showed the SVG paths were present, but screenshots showed only axes and gridlines.
- **Solution:** Added `isAnimationActive={false}` to all `Bar`, `Line`, and `Area` components in static-domain dashboards. This forces Recharts to render the final state immediately instead of relying on an animation that may not complete in headless/browser-automation contexts.
- **Prevention:** When doing automated visual QA, disable Recharts animations globally or per-chart. Always verify the rendered output, not just DOM presence.

### Lesson: Growth-index baselines must be chosen from the relevant time period
- **Mistake:** SpendingDashboard computed cumulative growth indexes from the first row of `ALBERTA_ACTIVITY_VOLUME_TREND` (1975-1976). Many baseline values were zero, producing `NaN`/`Infinity` indexes and hiding all series except spending.
- **Solution:** Changed the baseline to the fiscal year 2021-2022 (the chart's documented base year) and added a `safeIndex` helper to handle any zero bases gracefully.
- **Prevention:** When computing indexed growth, always align the baseline with the chart's documented base period and guard against division by zero.

### Lesson: If backend data is wrong, skip the chart — don't patch the data in the frontend
- **Mistake:** Long Term Care "Wait Times & Placement Timelines" chart showed zero dips and flatlines because `CONTINUING_CARE_PLACEMENT_STATS` contains many records with `daysWaitingP50 = 0` and `daysWaitingP90 = 0` for years/zones where the data wasn't collected. I initially tried averaging and filtering the data in the frontend.
- **Solution:** Reverted the frontend data-manipulation changes and left the chart rendering the data as-is. The fix belongs in the backend pipeline (populate real wait-time values or drop incomplete records), not in the UI layer.
- **Prevention:** Frontend chart fixes should only change how data is rendered, not the data itself. When the data is incomplete or wrong, flag it for the backend/data pipeline instead of patching it in the component.


## Session: 2026-07-05 (MEDIUM Fetcher Sprint Completion)

### Lesson: CIHI indicator data tables follow a predictable URL pattern
- **Fact:** Every CIHI indicator page at `/en/indicators/{slug}` has a data table XLSX at `https://www.cihi.ca/sites/default/files/document/data-file/{id}-{slug}-data-table-en.xlsx`. The numeric ID and slug appear in the indicator page HTML.
- **Implication:** You can systematically discover and fetch all CIHI indicators by paginating the indicator library, extracting XLSX links from each page, and downloading them. Each XLSX has a "Table 1" sheet with a header row, then data rows filtered by Province/Territory.
- **Prevention:** When a data source has a predictable URL pattern, build a generic fetcher that iterates over all indicators rather than hardcoding individual URLs.

### Lesson: CIHI priority procedures XLSX is a comprehensive cross-domain dataset
- **Fact:** The `wait-times-priority-procedures-in-canada-2008-2025-data-tables-en.xlsx` file (871KB) contains 20,510 rows covering cancer surgery waits, joint replacement waits, diagnostic imaging waits, and more — all by province/region/year/metric.
- **Implication:** A single XLSX can populate multiple dashboard domains (cancer, surgical, diagnostic). Classify records by indicator name keywords and route to the appropriate data file.
- **Prevention:** Before building separate fetchers for each domain, check if a single comprehensive dataset covers them all.

### Lesson: Alberta RVD has multiple tabs with embedded Plotly data
- **Fact:** The Alberta Respiratory Virus Dashboard has 5 tabs (summary, severe-outcomes, laboratory-testing, outbreaks, immunizations), each with embedded Plotly JSON traces. The `?data={tab}` query parameter selects the tab.
- **Implication:** A single scraper can fetch all tabs by iterating over the `?data=` parameter, extracting Plotly data from each page, and writing to different data arrays.
- **Prevention:** When a dashboard has multiple tabs/views, check if they all use the same data embedding pattern — one scraper can cover them all.

### Lesson: NOTIFIABLE_DISEASE_INCIDENCE has no structured data endpoint
- **Fact:** Alberta's notifiable disease incidence data is published only in annual PDF reports and individual disease management guidelines on Open Alberta. There is no CSV/XLSX/JSON dataset for case counts.
- **Implication:** This array remains hand-authored. It's a legitimate hand-authored array with no automated source, not a missing fetcher.
- **Prevention:** Not all MEDIUM arrays can be automated. When no structured data endpoint exists after thorough search, document it as hand-authored and move on.

### Lesson: standardsandlicensing.alberta.ca does not have a public facility registry
- **Fact:** The site publishes standards/regulations but does not have a public facility search/registry page. The `/continuing-care/public-registry` path returns 404.
- **Solution:** Use the AHS continuing care page (`albertahealthservices.ca/cc/page15328.aspx`) instead, which lists designated supportive living and long-term care facilities.
- **Prevention:** Before retargeting a scraper to a new URL, verify the URL actually exists and has the expected content.

## Session: 2026-07-05 (Hand-authored Data Verification)

### Lesson: Hand-authored data can be wildly wrong — verify against real sources
- **Mistake:** `NOTIFIABLE_DISEASE_INCIDENCE` claimed 18 measles cases in Alberta 2025. The actual number was **2,008** — a 100x error. `ENVIRONMENTAL_ADVISORIES` had 2 of 4 entries fabricated (Coalhurst boil water advisory doesn't exist; Bow River E. coli advisory was actually a river safety advisory for flow/turbidity, not bacteria). `CONTINUING_CARE_COMPLIANCE` had fabricated inspection dates and violation counts for real facilities.
- **Solution:** Removed all three arrays from the data files AND from the dashboard components. The PublicHealthDashboard lost its 'notifiable' and 'advisories' subtabs. The ContinuingCareDashboard lost its 'compliance' subtab.
- **Prevention:** Every hand-authored array must be web-searched against real sources before display. Round numbers and "plausible" values are not verification. If you can't find a primary source, remove the data.

### Lesson: RVD scraper overwrote hand-authored arrays with incompatible data
- **Mistake:** The `albertaRespiratoryVirusScraper` wrote to `RESPIRATORY_VIRUS_SURVEILLANCE` and `CHILDHOOD_IMMUNIZATION_COVERAGE` keys, overwriting hand-authored data that had different field structures. The scraper wrote `{virus, weekEnding, count}` but the dashboard expected `{virus, season, positivityRatePct, icuAdmissions}`. This caused a runtime `TypeError: Cannot read properties of undefined (reading 'filter')` crash.
- **Solution:** Renamed the scraper output keys to `RVD_RESPIRATORY_CASE_COUNTS` and `RVD_IMMUNIZATION_DOSES` to avoid clashing with hand-authored arrays. Restored the original hand-authored data from `publicHealthData.ts`.
- **Prevention:** Automated scrapers must not write to the same keys as hand-authored data unless they produce identical record schemas. Use a prefix (e.g., `RVD_`) to distinguish scraper-generated data from hand-authored data.

### Lesson: VIRTUAL_MD_COHORT_STUDY data is verified true
- **Fact:** The Virtual MD cohort study data (19,312 patients, 55.7%/60%/52.5% follow-through rates) exactly matches the published study in the Canadian Journal of Emergency Medicine (June 2025).
- **Implication:** Hand-authored data from real research papers can be accurate. The key is verifying against the primary source.

### Lesson: Hand-authored metadata blocks enable transparency
- **Solution:** Added `_handAuthoredMetadata` blocks to each data-*.json file with per-array `source`, `vintage`, `lastVerified`, and `verification` fields. Dashboard components now display "Hand-authored · Verified {date} · {source}" badges near hand-authored data sections.
- **Prevention:** Always label hand-authored data with its source and verification date so users can assess reliability.

## Session: 2026-07-05 (Category 3 Workforce XLSX Sheet Parsing)

### Lesson: Sheet column truncation can silently drop data needed by later parsers
- **Mistake:** The `cihiWorkforceFetcher` truncated the Phyprofile sheet to 16 columns (`decoded.e.c = 15`, column P) to limit the early physician-supply parse. When I added `parseAgeProfile` for `WORKFORCE_AGE_PROFILE_CIHI`, it ran AFTER that truncation and silently got `undefined` for the `65-69`, `70+`, and `<25` columns (which live in columns Q–T). This produced `over65Pct: 0` for all physician groups — a plausible-looking but completely wrong value.
- **Symptom:** Age bins summed to ~89% instead of ~100%, and `over65Pct` was 0 for physicians but correct for nursing/allied (whose sheets were not truncated).
- **Solution:** Removed the Phyprofile column-truncation block entirely. SheetJS handles the full 26-column sheet fine; the truncation was a leftover optimization that became a landmine when a later parser needed the dropped columns.
- **Prevention:** Never mutate a workbook sheet's `!ref` to truncate columns if any downstream parser might need those columns. If you must limit scope, read into a separate object or filter by column at parse time rather than mutating the shared sheet. When adding a new parser to an existing function, audit every prior mutation of the shared sheet object.

## Session: 2026-07-05 (Category 2 Array Verification)

### Lesson: Fabricated doctor names in SPECIALISTS_LIST
- **Mistake:** `SPECIALISTS_LIST` contained 8 doctor names (e.g., "Dr. James Arbour", "Dr. Sarah Tremblay") that do not exist in the CPSA physician registry. All 8 names were fabricated. `SPECIALIST_COMPARISONS` used the same fake names.
- **Solution:** Removed both arrays from data-surgical.json and removed all references from SurgicalDashboard.tsx (interface fields, state, useMemo, JSX, subtabs).
- **Prevention:** Never fabricate individual person names. If you can't verify a doctor exists in the CPSA registry, don't include them. Use aggregate statistics instead.

### Lesson: Zone-level cancer screening rates are not publicly available
- **Mistake:** `CANCER_SCREENING_RATES` claimed zone-level breakdowns (Calgary 66.4% breast, 71.2% cervical). Actual provincial rates are 62.9% breast, 62.4% cervical. Zone-level data is NOT publicly reported by AHS/Screening for Life.
- **Solution:** Removed CANCER_SCREENING_RATES from data-cancer.json and removed the screening subtab from CancerDashboard.tsx.
- **Prevention:** Don't fabricate geographic breakdowns that aren't published. If only provincial-level data exists, show provincial-level data only.

### Lesson: LGA data with population: 0 is placeholder data
- **Mistake:** `REGIONAL_LGA_DEMAND` had `population: 0` and `annualEdVisits: 0` with placeholder text "See Regional Inequity dashboard for full profile". `SERVICE_ACCESS_METRICS` and `TRAVEL_FOR_CARE` used fabricated LGA names with made-up metrics. `LGA_COMMUNITY_NEEDS` used non-standard LGA names with fabricated physician/hospitalization rates.
- **Solution:** Removed all 4 arrays from their respective data files and removed all references from 3 dashboards (SystemFlow, RegionalInequity, PrimaryCare).
- **Prevention:** Zero values and placeholder text are red flags. If you don't have real data for a geographic area, don't create fake data. Remove the feature until real data is available.

### Lesson: ADDICTION_BED_CAPACITIES had mix of real and fake sites
- **Mistake:** 3 of 7 sites were real (Calgary Alpha House 42 beds correct, Lethbridge Recovery Community 50 beds correct, George Spady Society real but wrong bed count: said 30, actual is 41+19=60). 2 sites were fake ("Adanac Recovery Community" doesn't exist, "Grande Prairie Youth Addiction Centre" doesn't exist). Red Deer bed count was wrong (said 40, actual is 75). "Avenue Treatment Centre" could not be verified.
- **Solution:** Replaced all 7 records with verified real data: George Spady Society (Aurora Centre) 41 beds, Calgary Alpha House 42 beds, Lethbridge Recovery Community 50 beds, Red Deer Recovery Community 75 beds, Grande Prairie Recovery Community (planned, opening fall 2027) 50 beds, Lakeview Recovery Community (Gunn) 75 beds, Adeara Recovery Centre (Edmonton) 20 beds. Available beds set to null because real-time bed availability is not publicly published.
- **Prevention:** Verify every facility name against official sources (alberta.ca, organization websites). Real-time bed availability is not publicly available — don't fabricate it. Use null for unknown values.

### Lesson: Facility names real but metrics fabricated
- **Mistake:** `SURGICAL_FACILITIES` (20 records), `FACILITY_COMPARISONS` (10 records), and `FACILITY_IMAGING_WAITS` (8 records) all use real AHS facility names but have fabricated operational metrics (OR utilization rates, waitlist sizes, P50/P90 wait days, surgeon counts).
- **Solution:** Kept the arrays (facility names are real and useful) but added `_handAuthoredMetadata` marking metrics as "estimated" with verification notes explaining that facility names are verified but operational metrics could not be confirmed against published sources.
- **Prevention:** When facility names are real but metrics are fabricated, clearly label the metrics as estimated. Don't present fabricated metrics as verified data.

## Session: 2026-07-05 (Data Timestamps — Phase 22)

### Lesson: server.ts missing /api/data/:domain endpoint
- **Mistake:** Fetch-based dashboards (Cancer, PrimaryCare, Workforce) call `fetch('/api/data/:domain')` but server.ts had no such route. Vite's SPA fallback returned index.html (HTML) instead of JSON, causing `SyntaxError: Unexpected token '<'` and crashing the dashboards.
- **Solution:** Added `/api/data/:domain` endpoint to server.ts that maps domain names to `data-*.json` files and serves them as JSON.
- **Prevention:** When dashboards use `fetch('/api/data/...')`, verify the server has a matching API route. The Vite SPA fallback will silently return HTML for any unmatched route, which fails as JSON.

### Lesson: useSyncStatus getDomainResult crashed on null syncStatus
- **Mistake:** `getDomainResult(syncStatus, 'disruptions')` checked `if (!syncStatus.results)` but didn't check if `syncStatus` itself was null first. When the sync status API returned a response without a `results` array, `syncStatus` was non-null but `results` was undefined, causing "Cannot read properties of undefined (reading 'find')". When `syncStatus` was null (initial load), it crashed with "Cannot read properties of null (reading 'results')".
- **Solution:** Changed to `if (!syncStatus || !syncStatus.results) return null;`.
- **Prevention:** Always null-check the parent object before accessing nested properties. The original code had `if (!syncStatus) return null;` but it was accidentally removed during an edit. Double-check edits don't remove safety guards.

### Lesson: Static-import dashboards need metadata exported from TS data files
- **Mistake:** Added `_dataMetadata` to JSON data files and expected dashboards to use it. But 10 of 15 dashboards use static imports from TS data files (e.g., `import { SUBSTANCE_HARM_TRENDS } from '../mentalHealthData'`), not `fetch('/api/data/...')`. The JSON `_dataMetadata` was invisible to them.
- **Solution:** Exported `_dataMetadata` constants from each TS data file (mentalHealthData.ts, continuingCareData.ts, patientExperienceData.ts, publicHealthData.ts, regionalInequityData.ts, spendingData.ts) and imported them into the dashboards.
- **Prevention:** Know which dashboards use `fetch` vs static imports. Fetch-based dashboards get metadata from the API response. Static-import dashboards need metadata exported from the TS data file.

### Lesson: Vite dev server port conflicts cause stale builds
- **Mistake:** Started `npx vite --port 3004` but port 3004 was already in use. Vite silently moved to port 3006. The browser was still hitting port 3004 (old stale server) while the new server was on 3006.
- **Solution:** Kill all processes on the target port before starting. Use `lsof -ti :3004 | xargs kill -9` first. Verify with `curl` after starting.
- **Prevention:** Always kill existing processes on a port before starting a new server. Verify the server is actually on the expected port with `curl -s -o /dev/null -w "%{http_code}"`.

### Lesson: Subagents may not complete work when assigned multiple files
- **Mistake:** FixGroup3 and FixGroup4 (subagents assigned to add DataTimestamp to 3 dashboards each) reported "completed" but actually added 0 DataTimestamp components to their assigned dashboards. The dashboards had no DataTimestamp imports or usage.
- **Solution:** Verified each dashboard after subagent completion. Found 6 dashboards missing DataTimestamp. Dispatched 2 new subagents to fix them.
- **Prevention:** Don't trust subagent self-reports alone. Verify the actual changes by grepping for the expected imports/components in each file.

## Session: 2026-07-06 (Causal Flow Simulator Removal)

### Lesson: Reverting uncommitted changes can resurrect deleted features

- **Mistake:** Running `git checkout` to resolve a local JSX syntax error reverted all changes in `SystemFlowDashboard.tsx` back to the index state. This clean index state still contained the obsolete `Causal Flow Simulator` (which had been marked for deletion due to simulated/fabricated formula data). Re-applying changes without checking the baseline resulted in accidentally resurrecting the simulator.
- **Solution:** Completely remove the Causal Flow Simulator state (`simulatorStress`, `simulatedValues`), icon imports (`Gauge`), subtab button navigation, and JSX render blocks. Always standard-verify code differences before checking out files.
- **Prevention:** Keep a detailed log of feature exclusions. Re-verify the subtab selection and index state to ensure deleted placeholder simulation components are not reintroduced.

## Session: 2026-07-06 (Data Freshness Language & Timezone Harmonization)

### Lesson: Internal pipeline names and "scrape" language must not reach the UI

- **Mistake:** The standardized last-updated banner in `App.tsx` displayed "Scraped daily" for the disruptions tab fallback, and the `DataTimestamp` component was gutted and returning `null` so per-dashboard banners were missing. Where `DataTimestamp` did render, internal pipeline IDs like `goodcaringScraper`, `ahsAsiScraper`, and `albertaSubstanceUseScraper` would have leaked to users.
- **Solution:** Replaced "Scraped daily" with a dynamic timestamp fallback (or "Updated daily") in `App.tsx`. Restored `DataTimestamp.tsx` to render both full and compact banner layouts. Added a `sanitizeSource()` helper that maps internal pipeline IDs to human labels (e.g., `powerbiScraper` → "Alberta Wait Times Reporting", `albertaSubstanceUseScraper` → "Alberta Substance Use Surveillance"). Forced all date formatting to `timeZone: 'America/Edmonton'` so every banner shows the same Edmonton time.
- **Prevention:** Centralize source-name sanitization in the display component rather than editing every data file. Always use explicit `timeZone` options in `toLocaleString`/`toLocaleDateString` calls for data freshness; never rely on browser-local time. Audit banner text for implementation jargon before shipping.


## Session: 2026-07-07 (Dashboard Trend Panel Interactivity)

### Lesson: Dashboard metrics clickability to show historical trends
- **Mistake:** Dashboard overview/KPI metrics were static and non-interactive, giving users no indication that historical trend data exists behind them.
- **Solution:** Implemented the proven toggle-trend pattern (from SystemFlowDashboard) consistently across all other dashboards. Clickable overview cards are styled with hover:scale-[1.02], active outline borders, tabIndex={0}, and a BarChart2 icon showing "Click to View Trend" / "Active: Hide Trend" labels. AnimatePresence-wrapped AreaCharts expand immediately below the card grid when clicked or key-activated (Space/Enter).
- **Prevention:** Ensure dashboard KPIs that have backing time-series data provide visible affordance of interactivity and render detailed trend panels to give context to latest values.

### Lesson: Recharts AreaChart requires Area/AreaChart imports, not LineChart/Line
- **Mistake:** Added `LineChart` and `Line` imports to Recharts in `ContinuingCareDashboard.tsx` and `SurgicalDashboard.tsx` even though the trend panels were changed to render `AreaChart` and `Area`. This introduced unused imports.
- **Solution:** Cleaned up unused Recharts imports to prevent TypeScript build warnings/errors.
- **Prevention:** Always match imports exactly with the JSX elements actually rendered in the file.

### Lesson: Map trend years to actual populated data years to prevent NaN values
- **Mistake:** Toggled trend stats and charts mapped a static list of years `['2021', '2022', '2023', '2024', '2025']` for continuing care, but the dataset `CONTINUING_CARE_PLACEMENT_STATS` only had records for 2021, 2023, and 2025. This caused the chart and stats calculation to divide by zero on unpopulated years, leading to `NaN` values.
- **Solution:** Restricted the years array to only contain populated years: `['2021', '2023', '2025']`.
- **Prevention:** When computing aggregations over year groups, verify that the dataset contains records for all mapped years, or filter out NaN values dynamically from the computed series.

### Lesson: Subagents may silently fail to write files they report as completed
- **Mistake:** The `ContinuingCareTrend` subagent claimed completion but did not actually write its modifications to `ContinuingCareDashboard.tsx`, leaving it with no changes and no diff.
- **Solution:** Manually verified the file changes in the workspace, implemented the clickable trend cards and trend panels in `ContinuingCareDashboard.tsx` directly, and confirmed a clean project-wide compile.
- **Prevention:** Do not rely solely on subagent execution logs. Always verify file diffs and search for key symbols (`AnimatePresence`, `motion`) in the target files before declaring success.


## Session: 2026-07-07 (Diagnostic Lab Waits — 30-Minute Updates via APL REST API)

### Lesson: Hidden REST API behind a Blazor/SignalR frontend
- **Mistake:** The QMe booking site (`qme.albertaprecisionlabs.ca`) is a Blazor Server + SignalR app with reCAPTCHA Enterprise + Altcha anti-bot. Initial investigation assumed Puppeteer browser automation was the only way to get lab wait times — a fragile, slow, resource-intensive approach. A competing plan discovered a hidden REST API (`qmeapi.albertaprecisionlabs.ca/api/location`) that the Blazor frontend calls internally.
- **Solution:** Verified the REST API directly with `curl`: `GET https://qmeapi.albertaprecisionlabs.ca/api/location` returns 153 lab sites with `WaitTime`, `SaveMyPlace`, coordinates, hours — no auth, no captcha, open CORS, 46ms response. Built a simple axios fetcher (`aplLabWaitTimesFetcher.ts`) modeled on `erWaitTimesFetcher.ts`, not a Puppeteer child process. The entire Puppeteer/Blazor/SignalR/captcha path was dropped.
- **Prevention:** Before committing to browser automation for a JS-rendered site, audit the site's network traffic for internal REST APIs. Blazor Server apps often have a companion API domain (e.g., `qmeapi.*` alongside `qme.*`). A `curl` probe takes 5 seconds and can eliminate hours of fragile scraper work.

### Lesson: Static TS imports silently defeat runtime data updates
- **Mistake:** `DiagnosticDashboard.tsx` imported `LAB_LOCATION_WAITS` directly from `../diagnosticData` (a build-time TypeScript constant). Even though the `/api/data/:domain` endpoint existed and the fetcher wrote to `data-diagnostic.json` every 30 min, the dashboard never re-fetched — users saw bundled constants forever. The Phase 3 "fetch conversion" from an earlier sprint never reached this dashboard.
- **Solution:** Converted the dashboard to `fetch('/api/data/diagnostic')` + `useState`/`useEffect`, mirroring the `App.tsx` `/api/hospitals` pattern. All five data arrays now read from fetched state with null guards in every `useMemo`.
- **Prevention:** When a dashboard is supposed to show live data, verify it actually calls `fetch` at runtime — not just that the endpoint exists. A static import is a build-time snapshot; only a runtime fetch sees updates. Grep for `fetch('/api/data/` in the component to confirm.

### Lesson: Code mapping between hand-authored and API data is often infeasible — replace, don't merge
- **Mistake:** The plan initially proposed mapping 52 hand-authored lab records to 153 API sites by code. Only 1 of 52 codes matched (`SHCC`). Name matching was also unreliable (22/52 fuzzy). The hand-authored list was hospital-based; the API is community-site-based — largely different locations.
- **Solution:** Replaced `LAB_LOCATION_WAITS` entirely with the 153 API sites. Made `dailyVolume` and `peakHours` optional in the `LabLocationWait` interface (the API doesn't provide them; they were unverified estimates anyway). Hid the Peak Hours / Daily Volume UI boxes when the fields are absent.
- **Prevention:** When replacing hand-authored data with a live API, don't assume codes or names match. Test the overlap first. If the overlap is low, replace entirely rather than building a fragile mapping table. Make hand-authored-only fields optional and hide the UI when they're absent.

### Lesson: Scheduler dynamic imports are intentional — don't refactor to static
- **Mistake:** The scheduler uses `await import('./pushClient')` and `await import('./syncStatus')` inside pipeline functions. This looks like a violation of the "no dynamic imports" rule, but the dynamic imports are intentional: they lazy-load the push client only when a push actually happens, avoiding circular dependency issues at module load time.
- **Solution:** Matched the existing dynamic import pattern when adding `runLabWaitsPipeline()`. Did not refactor the existing `runErWaitTimesPipeline` or `runDailySync` to static imports.
- **Prevention:** When adding new code to an existing module, match the established pattern even if it looks suboptimal. The pattern may exist for a reason (circular deps, lazy loading, conditional initialization). Refactoring existing code is scope creep — do it in a dedicated cleanup sprint, not while adding a feature.

## Session: 2026-07-07 (Lab Wait Trend Logging — Snapshot Layer & Charting)

### Lesson: parseWaitTime had a pre-existing accumulation bug — totalMins was never summed
- **Mistake:** `parseWaitTime()` in `aplLabWaitTimesFetcher.ts` matched `hrMatch` and `minMatch` but returned `totalMins` (always 0) without first adding `parseInt(hrMatch[1]) * 60` and `parseInt(minMatch[1])`. Every numeric lab wait would have been logged as 0 minutes in snapshots.
- **Solution:** Added the two `totalMins +=` lines before the `if (hrMatch || minMatch) return totalMins` guard.
- **Prevention:** When adding logging that depends on an existing parser, unit-test the parser with real inputs ("1 hr 30 min", "45 min") before relying on its output. A parser that returns the right type but wrong value is worse than one that throws.

### Lesson: Snapshot retention must scale with site count, not copy the ER fetcher blindly
- **Mistake:** Mirrored the ER fetcher's 365-day retention for lab snapshots. But 153 labs × 48 fetches/day × 365 days ≈ 2.7M entries (~400MB) loaded into memory and rewritten every 30 min — the ER fetcher has far fewer sites so 365 days is fine there.
- **Solution:** Capped lab retention to 90 days (~660K entries, ~100MB), preserving seasonal trend visibility without unbounded growth.
- **Prevention:** When copying a pattern from one pipeline to another, scale the retention/cadence parameters by the new data volume. Don't assume the same numbers work for a 10× larger site count.

### Lesson: APL API returns "Closed" for all 153 sites overnight — empty snapshots are expected, not a bug
- **Mistake:** After running the fetcher at 3 AM, `data-lab-snapshots.json` was `[]` and it looked like the logging layer was broken. In fact the APL API genuinely returns `WaitTime: "Closed"` for every site overnight — the sentinel is correctly skipped by the `typeof waitTimeMin === 'number'` guard.
- **Solution:** Verified the raw API response (all 153 `Closed`), then unit-tested the snapshot append logic with synthetic numeric/sentinel inputs to confirm 4/6 numeric waits were logged and 2 sentinels skipped.
- **Prevention:** When a data pipeline produces empty output, check the source API's actual response first — it may be a time-of-day artifact, not a code bug. Keep a synthetic test handy to prove the logging path works independently of source data availability.

## Session: 2026-07-07 (Trend KV Push Pipeline — Deployed Parity)

### Lesson: ER trend KV keys were never pushed — the entire deployed trend pipeline was broken
- **Mistake:** The Cloudflare worker reads pre-computed keys (`trends-all-24h`, `trends-zones-7d`, `trends-max-stats`, `trends-${hospitalId}-30d`) from `SNAPSHOTS_KV`, but no code anywhere computed or pushed those keys. The push endpoint only wrote to `DATA_KV` as `data-${domain}`. So the deployed dashboard's ER trend charts were all empty unless someone manually seeded KV.
- **Solution:** Created `trendsPusher.ts` that computes all trend aggregates from in-memory snapshots and pushes them as a `{ kvKey: value }` map. Extended the worker push endpoint to route snapshot domains (`er-trends`, `lab-trends`) to `SNAPSHOTS_KV` and iterate the map, writing each key individually.
- **Prevention:** When adding a worker read endpoint that reads from KV, trace the full write path — who computes and pushes that key? A read endpoint with no writer is dead code.

### Lesson: Per-facility KV pushes don't scale — 153 labs × 3 ranges = 459 writes per cycle
- **Mistake:** Initially planned to push per-lab and per-hospital trend keys to KV. 153 labs × 3 ranges = 459 KV writes every 30 min, and 29 hospitals × 3 ranges = 87 writes every 10 min. Cloudflare may rate-limit or reject this volume.
- **Solution:** Only push provincial/zone/max-stats aggregates to KV (7 keys for ER, 3 for labs). Per-facility trends are served by the local server from in-memory snapshots. The deployed dashboard shows provincial trends; per-facility detail is local-only.
- **Prevention:** When pushing to Cloudflare KV, count the keys × frequency. KV is not designed for high-volume per-entity writes. Aggregate at the push layer and keep per-entity queries on the local server.

## Session: 2026-07-07 (System Flow Auto-Update & Daily Sync Reliability)

### Lesson: Subagent edits can be silently lost in a busy working tree
- **Mistake:** Two subagents reported completing changes (adding `daily-sync` to `package.json`, fixing `syncStatus.ts` to treat `manual` as non-failure), but the edits did not persist in the final working tree. A third agent's write to `scheduler.ts` and a stash/re-apply cycle in `SystemFlowDashboard.tsx` likely clobbered the package.json and syncStatus.ts changes. The result was a broken `npm run daily-sync` and a `data-sync-status.json` still showing `status: "failed"` after a successful daily run.
- **Solution:** Parent agent verified every claimed change by re-reading the file and re-running the affected command. Re-applied the missing `package.json` script, re-applied the `syncStatus.ts` rollup fix, and added `'manual'` to the `SyncStatus` union in `types.ts`.
- **Prevention:** When multiple agents touch the same repo, do not trust "it passed" reports from subagents without reading the actual file or running the command that exercises the change. Parent agent must own final verification.

### Lesson: Static `import type` and static module imports are enforced project rules
- **Mistake:** `scheduler.ts` used dynamic `await import('./pushClient')` and `await import('./trendsPusher')` inside functions. The project rules require static imports for modules known at author time, and the linter/type checker rejected this pattern. After rewriting `scheduler.ts` to remove the dead daily `setInterval`, the dynamic imports also had to be converted to static imports.
- **Solution:** Replaced all dynamic imports in `scheduler.ts` with top-level static imports (`pushToCloudflare`, `pushErTrends`, `pushLabTrends`, `runAplLabWaits`). This made the module dependency graph explicit and satisfied the rule.
- **Prevention:** Read the project rules before editing. Prefer static imports by default; reserve dynamic imports for genuinely runtime-selected module specifiers.

### Lesson: Multiple writers to one JSON file need a shared metadata merge contract
- **Mistake:** Three pipelines (`acuteCareScraper`, `ahsWeeklyEdLosScraper`, `cihiMhSafetyFetcher`) all read-modify-write `data-system-flow.json`. Adding a top-level `_dataMetadata` block risked one writer clobbering another's metadata entries on every run.
- **Solution:** Created a shared `metadataHelpers.ts` with `buildMetadataEntry()` and `mergeDataMetadata()`. Each writer only stamps metadata for the arrays it owns, merging into the existing `_dataMetadata` object so sibling entries survive. Verified by re-running each scraper individually and confirming the other writers' entries remained byte-identical.
- **Prevention:** When several writers share a JSON file, never let any writer replace the whole metadata block. Establish a merge helper and per-writer ownership of keys before the first writer is modified.

### Lesson: `setInterval(24h)` in the server is unreliable for daily sync
- **Mistake:** The daily orchestrator ran inside the long-lived Express server via `setInterval(24h)`. This drifts, resets on every restart, and couples the heavy daily work (Puppeteer/CIHI) to the web server process. A crash in the daily sync could take the server down.
- **Solution:** Decoupled the daily sync into a standalone `src/pipelines/dailySync.ts` run by `npm run daily-sync`. Added a second launchd job (`com.alberta-hospital-pipeline-daily.plist`) with `StartCalendarInterval` at 06:00 MT, independent of the server. Removed the 24-hour `setInterval` from `scheduler.ts`; the server now only schedules fast ER (10 min) and lab (30 min) cycles.
- **Prevention:** Heavy, once-a-day batch work should not run inside the serving process. Use calendar-scheduled one-shot jobs (launchd, cron) for daily work and keep the server focused on fast, stateless intervals.

### Lesson: "Manual" pipeline results must not be counted as failures
- **Mistake:** `syncStatus.ts` rolled up daily results as `allSuccess ? 'success' : anyFailed || anyPartialOrSkipped ? 'partial_success' : 'failed'`. Pipelines returning `status: 'manual'` (sources that are blocked or partial) fell through to `'failed'`, so `data-sync-status.json` showed the entire daily run as failed even when 23/31 pipelines succeeded.
- **Solution:** Updated `recordDailySyncResults()` to treat `manual` as a non-failure status: success + manual → `partial_success`; only manual (no success) → `manual`; any failed → `partial_success` if there are successes, otherwise `failed`. Added `'manual'` to the `SyncStatus['status']` union.
- **Prevention:** Every distinct `SyncResult['status']` value must be handled explicitly in the rollup. Do not let a status fall through to a default that misrepresents the outcome.

### Lesson: agent-browser CLI refs are per-snapshot and `--headless` can be parsed as JS
- **Mistake:** Tried to reuse `[ref=e3]` from an earlier `agent-browser snapshot` after navigating the page again; refs are regenerated on each snapshot, so the click failed. Also tried `agent-browser eval "..." --headless`, but the CLI appended `--headless` into the evaluated JS string, causing `ReferenceError: headless is not defined`.
- **Solution:** Capture a fresh snapshot immediately before using refs, or use stable selectors (text/CSS) instead of refs. For `eval`, omit the `--headless` flag if the session is already headless, or check the CLI help for the correct global-option position.
- **Prevention:** Treat agent-browser refs as ephemeral. Use stable selectors for reusable scripts, and be careful with flag ordering on commands that take a free-form JS string argument.


### Lesson: Map centering must account for nearby hospitals and container sizing
- **Mistake:** `MapComponent.tsx` centered the map on the user's location with `map.setView([userLocation.lat, userLocation.lng], 8)`, but the marker appeared off-center in the viewport. The map container was still resizing, `invalidateSize()` ran independently, and the selected-hospital effect could override the user location. Also, `fitBounds` with every hospital would zoom out to the entire province.
- **Solution:** Switched to `map.fitBounds()` that includes the user plus hospitals within 100 km. Called `map.invalidateSize()` before the view change. Added a fallback `setView` to the user's location at zoom 11 when no nearby hospitals exist. Added `hospitals` to the effect dependency array so the map re-centers when nearby hospitals load after the location is set.
- **Prevention:** When centering a map on a user point, consider the surrounding context (nearby markers, container size, concurrent effects). Use `fitBounds` with a limited radius and `invalidateSize()` before view changes to avoid viewport drift.

### Lesson: Distinguish true zeros from missing data in dashboards
- **Mistake:** The System Flow dashboard rendered `0%` occupancy, `0h` P90 bed wait, and `0%` ALC for facilities that simply had no HQA FOCUS estimate. Users interpreted the zeros as real values rather than missing data.
- **Solution:** Added a `hasFlowData` helper in `SystemFlowDashboard.tsx` that treats `hospitalOccupancy === 0 && p90BedWait === 0 && alcRate === 0` as missing. Cells now render `—` for missing metrics, real-data facilities are sorted to the top of the grid, and a note explains that flow metrics come from HQA FOCUS and aren't available for all facility types. Provincial averages for ALC, LWBS, and P90 wait now exclude zero values.
- **Prevention:** When a data source uses `0` as a default/placeholder for missing values, the UI must explicitly distinguish missing from measured zero. Prefer explicit null/undefined in the data model, or at least render a clear placeholder and exclude missing values from averages.

### Lesson: Weekly ED LOS reports only cover major Edmonton/Calgary hospitals
- **Mistake:** The AHS Weekly ED LOS section in System Flow displayed `0` discharged/admitted counts and blank week-ending dates for 19 of 29 facilities. Users interpreted the zeros as real throughput data.
- **Solution:** Confirmed that AHS only publishes weekly ED LOS PDFs for 5 Edmonton and 5 Calgary major hospitals. Updated `SystemFlowDashboard.tsx` to sort facilities with PDF data first, render `—` for missing metrics, dim the placeholder cards, and add a note explaining the PDF coverage limitation.
- **Prevention:** When consuming PDF-derived data that does not cover the full facility universe, either filter the display to covered sites or explicitly mark missing entries. Do not let `0` serve as the default for 'not in source.'


### Lesson: Static data imports make dashboards stale even when scrapers run
- **Mistake:** Most dashboards imported hard-coded data constants from `src/*Data.ts` files. The 24-hour scrapers updated local JSON files, but the front end was still rendering the static TypeScript data, so users saw stale timestamps and stale values.
- **Solution:** Created `src/hooks/useDomainData.ts` and migrated Surgical, MentalHealth, ContinuingCare, PublicHealth, RegionalInequity, Spending, VirtualCare, and PatientExperience dashboards to fetch from `/api/data/:domain`. Updated `dailySync.ts` to call `pushAllToCloudflare()` after the orchestrator so all 15 domains are pushed to KV. Fixed `powerbiScraper.ts` to stamp `_dataMetadata.SURGICAL_RECORDS.lastUpdated` when it writes `data-surgical.json`.
- **Prevention:** Dashboards should never import live data as static constants. Always fetch from the API (local in dev, Cloudflare KV in prod). The daily-sync orchestrator must push every domain it updates. Every scraper that writes a JSON file must also update that file's `_dataMetadata` timestamp.

### Lesson: Missing _dataMetadata makes manual dashboards show Unknown/—
- **Mistake:** Six data files (data-cancer.json, data-continuing-care.json, data-mental-health.json, data-public-health.json, data-patient-experience.json, data-workforce.json) had no `_dataMetadata` block. The new standardized `DashboardHeader` component relied on `_dataMetadata`, so these tabs showed `MANUAL UPDATE`, `Last Update: Unknown`, and `Data Timestamp: —`.
- **Solution:** Injected real `_dataMetadata` for every array in those files, mapping each to its actual source, sourceVintage, and updateType. Fixed two dashboard header `arrayKey` mismatches (`PatientExperienceDashboard` used `PATIENT_SATISFACTION_STATS` which does not exist; `RegionalInequityDashboard` used `PROVINCIAL_BENCHMARKS` which does not exist). Updated every scraper/fetcher to preserve existing `_dataMetadata` via `mergeDataMetadata` and stamp the arrays it refreshes via `buildMetadataEntry`.
- **Prevention:** Every `data-*.json` file must have `_dataMetadata` covering every array. Every pipeline that writes a data file must merge metadata, not overwrite it. Dashboard headers must use an `arrayKey` that actually exists in the data file.

### Lesson: Stale data when the daily-sync launchd job is not loaded
- **Mistake:** Dashboard headers showed `AUTO-UPDATED (2D)` with old `Last Update` timestamps. The daily pipeline `com.alberta-hospital-pipeline-daily` was not running, so data files had not been refreshed since 2026-07-05 even though today was 2026-07-07.
- **Solution:** Removed the misleading relative-time suffix from the dashboard badge so it now simply reads `AUTO-UPDATED` or `MANUAL UPDATE`. The `Last Update` line continues to show the scraper run time and the `Data Timestamp` line shows the source vintage. Kicked off the daily sync (`launchctl kickstart`) and confirmed it is refreshing all domains; the job is loaded and scheduled for 6:00 AM daily.
- **Prevention:** After any maintenance that unloads launchd jobs, reload/enable the daily pipeline. Monitor `data-sync-status.json` and dashboard `Last Update` timestamps. Do not rely on a relative-time badge to communicate data vintage — it only reflects scraper run time, which can be much newer than the underlying source data.

### Lesson: Charts must trim leading zero/placeholder years instead of stretching to the full dataset range
- **Mistake:** The Health Spending dashboard's `ALBERTA_ACTIVITY_VOLUME_TREND` array spans 1975–2026, but activity metrics (surgeries, CT exams, lab tests, ED visits, admissions, physicians) only have real values from 2021–2022 onward; earlier years were `0` placeholders. The explorer charts rendered the full range, so the x-axis showed empty decades from 1976–1977 up to 2021–2022 and the stats displayed a baseline of `0` (e.g., "Baseline (2021-22): 0" for CT scans).
- **Solution:** In `SpendingDashboard.tsx`, added helpers to find the first non-zero data point for a KPI and to find the first year where all index-chart inputs are non-zero. Trimmed the explorer `AreaChart` data and the productivity-disconnect `LineChart` data to those starts. Replaced hardcoded `Baseline (2021-22)` / `Current (2025-26)` labels with data-driven fiscal-year labels. Now Annual Surgeries and CT Scan Imaging show only 2021–2022 through 2025–2026, while AHS Expense (which has data since 1975) still shows its full history.
- **Prevention:** Whenever a time-series dataset mixes real observations with placeholder zeros for missing years, filter the chart data to the span where the plotted metric actually has data. Make axis labels and baseline/current annotations derive from the filtered data, not hardcoded assumptions. Distinguish true zeros from missing data at the source or in the UI.

## Session: 2026-07-08 (Prioritized Audit Remediation Sprint)

### Lesson: JS spreading order can override key properties with defaults
- **Mistake:** Spreading default objects (like `defaultTravel`, `defaultAccess`) that had placeholder `'Loading...'` for `lgaName` *after* the active profile (`...p` or `...need`) inside `useMemo` resulted in the profile's real `lgaName` being overwritten by `'Loading...'` for every row in the Health Inequity matrix.
- **Solution:** Spread defaults first, or explicitly set key identifying properties like `lgaName` at the very end of the spread expression: `{ ...need, ...disease, ...ed, ...travel, ...access, lgaName: need.lgaName }`.
- **Prevention:** When merging objects from multiple sources or fallback defaults, place the authoritative identifying fields at the very end of the spread object.

### Lesson: Tree-sitter reads can hide syntax errors by eliding invalid tokens
- **Mistake:** A syntax error like `}))` instead of `))}` inside a JSX expression was parsed by tree-sitter in standard reads as `))` (hiding the trailing `}`), making the code look correct in the terminal view while remaining broken on disk and failing compilation.
- **Solution:** Read the raw file via `:raw` or verify the code using a raw diff or git diff to see the exact bytes on disk when encountering persistent syntax/JSX parsing issues.
- **Prevention:** When compiler errors contradict standard file reads, always fall back to raw reads (`:raw` selector) or git diff to inspect exact characters on disk.

### Lesson: Empty datasets in dashboards must be guarded to prevent NaN% and literal 0s
- **Mistake:** Under-populated arrays like `CONTINUING_CARE_COMPLIANCE` (empty `[]`) resulted in divide-by-zero operations that output `"NaN% compliant"` on screen. Missing values in regional inequity and spending datasets rendered as literal `0` / `$0` / `0 km` for non-count metrics.
- **Solution:** Guard calculations by checking array length before division (`total > 0 ? (count / total) * 100 : 0`). Check values in JSX and render `"—"` or `"Data not available"` for missing/fallback indicators instead of literal `0`.
- **Prevention:** Never assume a domain dataset is always populated. Build standard empty-state blocks and value guards for every rate, wait-time, or percentage metric.
## Session: 2026-07-16 (Cloudflare KV daily put limit)

### Lesson: Per-entity SNAPSHOTS_KV writes will exhaust free-tier put quota in hours
- **Mistake:** `trendsPusher.ts` wrote one KV key per hospital (`trends-er-raw-${id}`, ~31) and per lab (`trends-labs-raw-${id}`, ~60) on every successful ER (10 min) and lab (30 min) cycle. That alone is ~8.7k puts/day vs Cloudflare Workers KV free-tier ~1,000 writes/day. Domain data pushes are cheap; the raw series fan-out is not.
- **Solution:** Pack all ER raw series into `trends-er-raw` and all lab raw series into `trends-labs-raw` (one put each). Worker extracts by id on read, with legacy per-id key fallback. Throttle ER trend pushes to 30 min while still refreshing live `er-waittimes` every 10 min. Worker skip-writes when payload is byte-identical to existing value.
- **Prevention:** Before shipping any push path, compute `keys × cycles/day`. Keep free-tier under ~800 puts/day headroom. Prefer packed maps or aggregates over per-entity keys. Never re-write unchanged values.

### Lesson: Catch-all "Invalid JSON body" hid KV put-limit failures
- **Mistake:** The Worker push endpoint wrapped parse + KV writes in one try/catch and returned `400 Invalid JSON body` for any error. When free-tier KV put quota was exhausted, the client retried thrice every cycle with a useless message.
- **Solution:** Split JSON parse errors (400) from KV write errors (429 for quota/limit, 500 otherwise). Push client opens a cooldown until next UTC midnight on quota errors so it stops thrashing.
- **Prevention:** Never map all backend failures to a client input error. Distinguish validation vs infrastructure quota and fail closed with backoff.

### Lesson: Free-tier KV needs single-blob trends and local-only raw history
- **Mistake:** Even after packing per-facility keys, ER/lab trends still did 8+5 SNAPSHOTS puts every 30 min because aggregates were multi-key and packed raw always changed. Free-tier ~1k writes/day left almost no headroom.
- **Solution:** One SNAPSHOTS_KV blob per domain (`er-trends`, `lab-trends`); facility/lab raw series stay on the Mac mini; trends/labs cadence hourly; client content-hash skip + durable cooldown file; worker skip-identical on single put.
- **Prevention:** Budget as `keys × cycles/day` before shipping. Public edge should store precomputed chart blobs, not full time-series history.

## Session: 2026-07-22 (Urgent Care tab + Pages production branch)

### Lesson: Cloudflare Pages production branch is independent of git default
- **Mistake:** Deployed a frontend-only Urgent Care tab split with `wrangler pages deploy dist --project-name alberta-hospital-wait-times` (no `--branch`). Wrangler treated the upload as a **Preview** for branch `main`. Production (`alberta-hospital-wait-times.pages.dev`) stayed on an older build because the project's Pages **production branch** was historically pinned to **`test`**, not git `main`. Users saw no Urgent Care tab; only `main.alberta-hospital-wait-times.pages.dev` and the deploy preview had the new nav.
- **Solution (temporary):** Redeploy the same `dist/` with `--branch test` so Cloudflare marks it **Production** and updates the live hostname.
- **Solution (permanent):** PATCH the Pages project `production_branch` to `main` via the Cloudflare API (`/accounts/{account_id}/pages/projects/{project}`), update `npm run deploy:pages` to `--branch main`, and redeploy. Confirm with `npx wrangler pages deployment list --project-name alberta-hospital-wait-times` that the newest row is Environment=`Production`, Branch=`main`. Hard-refresh or check `index.html` for the new hashed asset — edge POPs can briefly serve mixed old/new HTML.
- **Prevention:** Keep Pages production branch aligned with git default (`main`). Always pass an explicit `--branch` in `deploy:pages`. After deploy, verify the bare `*.pages.dev` production hostname (not only the deploy preview). Use `npx wrangler` from the repo root (wrangler is not on PATH there). Pass `--commit-dirty=true` when local data JSON refresh files are intentionally uncommitted.

### Lesson: Production branch must match historical deploys, not the git default branch
- **Mistake:** Assumed pushing to GitHub `main` and deploying without an explicit Pages branch would promote the live site, because the git default branch is `main`.
- **Solution:** Treat Cloudflare Pages branch routing as an independent production pin. This project now uses **Production / `main`** (was historically **`test`**). Fixed the project setting rather than encoding the wrong branch forever.
- **Prevention:** Before any “ship to production” claim, run `pages deployment list` and open the bare `*.pages.dev` URL (not only a branch alias) in a clean browser session. If production is mis-pinned, fix the project setting — don't leave scripts targeting a stale label.

## Session: 2026-09-11 (Server uptime — retiring the 7-day rebuild requirement)

### Lesson: Age is not staleness — a build-artifact timer took the site down for 4 days
- **Mistake:** `scripts/start-server.sh` refused to start any `dist/server.cjs` older than 168h. The bundle had not actually drifted — no source file was newer than it — but on day 8 the guard refused every KeepAlive start, so launchd restart-looped 5,209 times and `:3004` was dead from 2026-09-07 19:53 until 2026-09-11. A site that is stable and rarely rebuilt died on a timer, and the alerting that should have caught it had no webhook configured.
- **Solution:** The guard now compares the bundle against its build inputs (`server.ts`, `src`, `index.html`, `vite.config.ts`, `package.json`, `tsconfig.json`). Real source drift logs a `Warning:` line and the server still starts; only a missing `dist/server.cjs` stays fatal. `scripts/preflight.sh` reports the same drift as a hard `FAIL`, so the signal survives without the downtime.
- **Prevention:** Fail closed only on conditions that make the artifact genuinely unusable. Never gate a supervised service's startup on a wall clock — under KeepAlive, any startup refusal compounds into an outage. Before adding such a check, prove that refusing to start cannot make things worse than running the older artifact.

## Session: 2026-09-26 (Fast-tier wedge — ER/lab timers stopped firing)

### Lesson: A live process is not a live pipeline — timers need their own watchdog
- **Mistake:** The server process stayed up and serving for ~35h while the ER/lab 10-min ticks never finished an attempt — no crash, no restart, no self-heal. The only recovery was restarting the process. Upstream APIs were healthy, the interval handles existed, and `erNextUpdate`/`labNextUpdate` markers only record that a run was *scheduled*, not that it finished.
- **Solution:** Track last-finish timestamps per fast tier plus in-flight flags, and run a 1-min watchdog that re-fires any tier overdue >15 min (skipping tiers already running). Expose the state as `fastTier` in `/api/health` and the edge worker, thread it through `check-data-health --json` into the notifier, and treat an overdue tier as critical so it pages before domain TTLs trip. Push client `fetch` calls now carry a 30s abort timeout, and each ER/lab push step is isolated so one slow push cannot strand the timestamps that prove freshness.
- **Prevention:** For every scheduled tier, record last-*finish* (not last-schedule), alert on overdue finishes, and self-heal by re-firing. Never let one network call without a timeout wedges the loop that proves liveness.

## Session: 2026-09-30 (PowerBI Chrome cache — un-awaited promise picked a dead browser)

### Lesson: Verify the browser binary exists before handing it to Puppeteer
- **Mistake:** `resolveChromePath()` passed `puppeteer.executablePath()` straight into `executablePath` without awaiting it (it returns a Promise in puppeteer 25) and without checking the file exists. A stale cached path from a removed Chrome install became the configured path, so every daily PowerBI run failed in under a second with "Browser was not found" while every other surgical source stayed green.
- **Solution:** Await the puppeteer path, check each candidate with an exists + executable check, skip dead ones, and let Puppeteer fall back to its own lookup when nothing verifies. Pin `CHROME_PATH` to the real system Chrome in the daily launchd job so a cache wipe can never pick a dead binary again.
- **Prevention:** Never pass an un-awaited or un-checked path into `executablePath`. Treat cached tool paths as hints, not truth — verify on every launch.
