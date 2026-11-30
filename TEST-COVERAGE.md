# Segregate regression tests

## Run the three-role suite

```sh
bun install --frozen-lockfile
bun run lint
bun run build
bunx playwright install chromium
bun run test:e2e
```

The suite starts the app and its Express APIs on loopback, loads a temporary municipal store, and substitutes identity verification keys for the isolated test project. It generates a fresh test password unless `SEGREGATE_E2E_PASSWORD` is supplied. In the local fixture, **Profile → Sign In with Google** opens a username/password dialog. The fixture users are `citizen`, `municipal`, and `ward`. The normal deployment never serves the fixture login route or uses its keys. The test setup blocks external API calls from the browser.

For interactive local testing, provide a temporary password in your shell and run `bun tests/e2e/serve.ts`, then visit `http://127.0.0.1:4178`. The fixture municipal admin covers Dewas and the ward officer covers Ward 1 only. Closing the test process discards the temporary municipal data.

## Coverage map

| Feature or privilege | Checks |
| --- | --- |
| Sign-in and landing | Wrong fixture password, the three account roles, expected landing, staff tabs, reload and session state. |
| All published privileges for the three roles | Compare the server's effective grants to the reviewed fixture. Each permission is checked per role. Domain-specific allow and deny requests cover enforcement independently of the permission response. |
| Citizen reporting | Open the complaint form, select a ward, upload evidence, submit, and check the receipt. Switch to the Ward 1 officer, resolve the complaint, and confirm the citizen sees the resolution without access to the photo. Existing civic issue tests cover anonymous reports, invalid evidence, tracking privacy, feedback, and lifecycle validation. |
| Citizen navigation and language | Visit Scan, Learn, Progress and Profile. Select Telugu in the header and check translated citizen content after reload. Existing suites cover camera/manual sorting, onboarding, junior learning, and guest action sync. |
| Ward workspace | Open each primary section, scope the ward directory, open the dashboard, issue-register and deadline calendars, navigate months, select dates, dismiss the picker and verify date filter requests. Existing ward operations tests cover inspections, metrics, and jurisdiction. |
| Municipal workspace | Open each primary section and verify municipality-wide ward access. Existing municipal administration and registry suites cover roster, role mapping, personnel assignments, import and audit behavior. |
| Complaint authorization | Citizen cannot list internal complaints. Municipal admin can see reports from Wards 1 and 7. Ward 1 officer cannot open or assign Ward 7 reports. Assign a Ward 1 report, resolve it, and verify the citizen tracking status. |
| Related domain features | The existing suites under `tests/` cover classification, telemetry, verified knowledge, privacy, transparency, establishment workflows, and storage. Run the corresponding suite when touching those areas. |

A section click verifies navigation. Each mutation needs its own test for success, validation, and denied access. Complete browser coverage of all secondary controls, live Firebase/Google and Gemini, real-device camera and speech, and full Telugu translation of staff screens remain separate checks. For the hosted acceptance gates, see [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md).


## Local verification record

On 30 November 2026 the three test accounts were exercised in the in-app browser. The ward and municipal primary sections opened, the ward date controls were usable, Telugu persisted after reload, and the citizen could attach a synthetic photo, submit the complaint, and see **Resolved** after the Ward 1 officer completed it. The isolated HTTP tests checked the three effective permission sets and the allowed and denied complaint operations. Headless Chromium and Firefox could not start in the managed Mac session. The automated browser suite is wired into Linux GitHub Actions for a full run.
