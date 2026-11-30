# Segregate release handoff

When asked to run Segregate or finish its release, follow [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md). Start with local verification, then complete the three checks on the hosted app. Carry out the checks you can and request only the missing access or authorization needed for the rest. Never mark a check passed without observing its outcome. Record the commit, date, deployment URL, and redacted evidence. Declare the scoped demo ready to go live only when all three hosted checks pass. Report any remaining blocker explicitly.

## Feature and role regression testing

Follow [TEST-COVERAGE.md](TEST-COVERAGE.md) for the three-account browser suite and domain tests. When adding or changing a feature, test its visible browser entry points and the server's allow and deny paths for each relevant role. Add a regression case for a reported defect before declaring it fixed. Keep temporary username/password sign-in in the loopback-only test harness. The regular app uses Google/Firebase sign-in. Report coverage gaps and unrun checks explicitly.
