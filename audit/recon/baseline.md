Phase 0 baseline

Recorded 2026-12-24 on branch main at commit 25ee174f, working tree clean before the audit folder was added.
Every later batch of fixes must match or beat these results.

Commands and results

- npm run typecheck --silent
  Result: passed, exit code 0, no output.

- npm run lint --silent
  Result: passed, exit code 0, zero errors and zero warnings.

- npm test --silent (vitest 4.1.9, default reporter)
  Result: passed, exit code 0.
  Test files: 1030 passed of 1030.
  Tests: 13557 passed of 13557.
  Duration: 90.87 seconds.
  No service keys were set in the shell, so no test could reach the live database.

- npm run build --silent (next build)
  Result: passed, exit code 0. Compiled successfully in 31.1 seconds.
  First Load JS shared by all: 106 kB. Middleware: 89.3 kB.
  One message logged during the build, to be raised as a finding:
  "[membership] /plus reader read failed Dynamic server usage: Route /plus couldn't be rendered statically because it used cookies."
  Full output with per-route sizes: audit/recon/baseline-build-output.txt

Safety checks made before running

- No lifecycle scripts in package.json, no instrumentation file.
- No dev server was listening on port 3000 or 3001, so the build did not disturb a running server.
- The build reads the live database and writes nothing to it. It was not followed by next start.

Not run, on purpose

- Every other package script. Many write to the live database or send something.
  Two that look harmless do too: beam:smoke writes rows and measure:manager-pulse deletes rows.
