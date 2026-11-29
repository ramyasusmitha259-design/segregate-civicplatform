# Segregate live verification

**Status at handoff on 30 November 2026: local checks passed, hosted release checks pending.** The target is the [Segregate demo site](https://segregate.ai.studio/). The release scope is the BUILD 2036 demo.

## Local baseline

Use Node 22 and Bun, as in the repository's GitHub Actions workflow.

```sh
bun install --frozen-lockfile
bun run lint
bun run build
node --import tsx --test tests/municipal_disk_store.test.ts tests/dewas_municipal_administration.test.ts tests/dewas_ward_operations.test.ts tests/dewas_civic_issues.test.ts tests/establishment_workspace.test.ts tests/server_api_classify.test.ts tests/gemini_failure_and_quota_mocked.test.ts
```

The TypeScript check and production build passed. The standard classification endpoint returned a stubbed Gemini recognition result that the rules engine mapped to dry waste. A citizen's missed-collection report remained trackable after an Express process restart. Service tests confirmed Zone 1 and Zone 2 access boundaries and public tracking of resolved reports in Wards 1 and 7 after reopening the disk store. These runs used local test data.

## Hosted release gates

- [ ] **Verify the deployment includes the patched commit.** Confirm the deployed revision through the hosting project's deployment history. If a deployment is pending, publish that revision with the project owner's authorization. Check a signed-out browser session against the same revision. Citizen features should load and staff workspace tabs should be hidden in the default configuration. Demo workspace previews require explicit opt-in with `VITE_ENABLE_DEMO_WORKSPACES=true`.
- [ ] **Complete a real Gemini photo scan.** The last hosted request returned HTTP 429 with `QUOTA_EXHAUSTED`, matching the provider quota response in the repository. Check the Google project behind the existing deployment key, which AI Studio manages in **Settings → Secrets** for an AI Studio project. Restore quota or configure an authorized server-side `GEMINI_API_KEY` with available quota. From the hosted citizen workspace, upload a clear photo of a known waste item such as a cardboard box. Pass when the app identifies the item and displays appropriate sorting guidance from the standard scan flow. Keep keys out of files, commits, chat, and test logs.
- [ ] **Complete an authenticated ward issue workflow.** Use an authorized Google/Firebase ward account. The repo's simulated Zone 1 and Zone 2 profiles cover Wards 1–6 and 7–12 respectively. Seed profiles alone do not provision Google accounts. With authorized demo data, file or select a clearly labeled missed-collection report in the officer's scope. Assign it with the appropriate staff role, resolve it with the ward officer, then confirm the original citizen tracking reference displays **Resolved** after refreshing. Verify the staff account sees the expected ward scope. Ask the account owner to complete sign-in if necessary. Avoid changing real citizen reports and keep tracking tokens out of the evidence.

## Release decision

Record each hosted check with its result, date, deployment revision, and brief evidence. If all three pass, report **Segregate is ready to go live for the BUILD 2036 demo**. If a check is blocked, leave it open and state the precise blocker.

The municipal JSON store is scoped to a single-instance demo with persistent storage. A live municipal rollout requires durable storage and a tested backup and restore process.
