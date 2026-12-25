# Taskbook technical verification

This report covers the six-page KoderTroop assessment. PASS indicates an observed result or a code review as described in the evidence column. Sharing the repository is a separate submission step.

## Final local candidate — 25 December 2026

The candidate was tested on Windows with Node.js 26.15.1, npm 11.21.3 and Chrome. A separate Compose project used alternate loopback ports and isolated volumes. An external test runner routed connections to those ports. Only disposable test accounts and fixtures were used. The installation used the local npm cache, a new .env secret and the checked-in dependency lock file.

| Check | Result |
|---|---|
| Clean install and build | PASS — 200 packages installed offline, no unreviewed install scripts, Vite compiled 318 modules. |
| Node test runner | PASS — 10 passed, 0 failed, 0 skipped. Five unit tests, the integration workflow and four nested checks. |
| Chrome regression | PASS — 1 workflow passed, 0 failed. Includes profile changes, task operations, filters, priorities, pagination and deadline transitions. |
| Compiled UI | PASS — HTTP 200, sign-in visible, no page errors on load and the protected proxy returned 401 without a token. Full interactive testing used the development server. |
| Deadline lifecycle | PASS — rejected invalid dates and missing offsets, normalized offset inputs to UTC, checked omission versus removal, MongoDB storage, Redis page updates, Elasticsearch and account isolation. |
| Browser time simulation | PASS — New York daylight-saving gap rejected. Due soon appeared while search hid the task. Dismissal did not suppress the later overdue alert. Completion suppressed it, reopening restored it, rescheduling cleared it, and deletion removed the active notification and schedule entry. |
| Profile security | PASS — tested a legacy account, name trimming, unique normalized email, current-password checks, new bcrypt hash, previous credentials and JWT rejection, and preservation of task ownership. |
| Additional local checks | PASS — 1,001 synthetic search matches reached page 101 with priority and completion filters. An unrelated owner saw no results. The initial fixture check used mismatched ports and was rerun with both sides isolated. |
| Service recovery | PASS — a dated task remained in MongoDB and the schedule during an isolated Elasticsearch outage. Automatic retry restored search without resubmission. A Redis outage produced HTTP 503 and normal authentication resumed after reconnection. |
| Data integrity | PASS — aggregate checksums of the original users and tasks matched before and after candidate testing. No customer records, checksums or credentials are needed to run the tests. |

The 11 automated results count the Node tests and the Chrome workflow once. The production smoke test, large search and service interruption checks were separate local exercises. The MongoDB restart check below was performed during an earlier verification.

## Required functionality and evaluation criteria

| PDF requirement or verification check | Status | Evidence |
|---|---|---|
| Node.js, Express and REST | PASS | POST /api/register and /api/login exercised through HTTP and Chrome. The PDF names GraphQL for task operations, so REST handles identity. |
| Apollo Server GraphQL API | PASS | Schema validation, resolver coverage and HTTP requests to /graphql. |
| Registration and login | PASS | Registration 201, duplicate 409, incorrect password 401, valid credentials issue a token. Browser registration and subsequent login worked. |
| Password storage | PASS | Read test user from MongoDB. No password field, bcrypt comparison succeeded with cost 12. |
| JWT sessions and protected routes | PASS | Verified HS256 signature, owner ID and two-hour lifetime. Missing, altered and expired tokens rejected. |
| MongoDB with Mongoose | PASS | User and Task models in server/models.js. Persisted title and owner checked after disconnect/reconnect. |
| Task fields | PASS | String title and description, Boolean completed, ObjectId userId referencing User, createdAt and updatedAt dates. Defaults and timestamps tested. |
| Persistence | PASS | Named records volume mounted at /data/db. Temporary marker survived a MongoDB container restart and was removed. |
| createTask | PASS | Returned ID, stored task, invalidated primed list and indexed both text fields. |
| getTasks | PASS | Authenticated list, empty account, repeated reads and changed completion checked. |
| updateTask | PASS | Changed title, description and completion. Old search result disappeared and new title matched. |
| deleteTask | PASS | Removed MongoDB record, invalidated Redis list, verified index document returned 404 and repeated delete failed. |
| Redis per-user caching | PASS | Empty list cached on miss. A controlled change in one test user's cache was returned by getTasks. Second account remained isolated. |
| Redis expiration and invalidation | PASS | Inspected TTL against 600 seconds, shortened one test entry to 1.5 seconds and observed MongoDB refill. Checked key removal on all three mutations. |
| Elasticsearch searchTasks | PASS | Title-only and description-only queries returned expected ID. Browser checked missing keyword. |
| Elasticsearch synchronization | PASS | Real index checked after create, update and delete with refresh=wait_for. |
| Account isolation | PASS | Account B could neither list nor search A's task and could not update or delete it by ID. |
| React registration and login views | PASS | Chrome switched forms, registered, reloaded, signed in and signed out. |
| Authentication state and GraphQL client | PASS | React Context holds session and Apollo Client. Reload clears the in-memory session. Queries and mutations ran through Vite proxy. |
| Task forms, display, editing and deletion | PASS | Chrome created a task with description, displayed it after login, renamed it and confirmed deletion. |
| Completion and filtering | PASS | Checked completion, Open, Completed and All views plus reopening. |
| Search UI | PASS | Chrome observed searchTasks requests for title, description and no-match keyword. |
| Simple responsive design | PASS | Chrome workflow switched between 1280, 320 and 375 CSS pixels. Checked horizontal overflow at each width. No physical-device or cross-browser certification. |
| Validation and errors | PASS | Invalid email, missing input, short password, blank title, excessive description length, malformed ID, absent task and unknown GraphQL field rejected. Generic server error handling reviewed. |
| Code organization and modern JavaScript | PASS | Reviewed ES modules, async operations, separate authentication, models, task resolvers, server setup, React components and tests. |
| Planning and integration | PASS | PLAN.md breaks down development. Real storage, cache and search were exercised together. |
| Installation and launch documentation | PASS | Fresh temporary copy with lockfile passed npm ci, secret generation, build and unit tests. Live workspace verified Compose, API and frontend. |
| Document key design decisions | PASS | README explains cache, direct indexing, Apollo, Context, local services and limitations. |
| Docker health | PASS | Compose configuration valid. MongoDB ping ok, Redis PONG and Elasticsearch green. Active probes were used because Compose defines no healthcheck directives. |
| Secret exposure review | PASS | Git exclusions verified. Scanned candidate files and compiled assets for the actual JWT secret and common token, credential URL and private key patterns. No real credentials identified. This is a scoped scan. |
| Dependency audit | LIMITED | Offline npm audit reported zero findings. The earlier registry check passed. No new online vulnerability check or container image scan was performed in the final local run. |
| Git initialization and remote configuration | PASS | The local `main` branch tracks `origin/main` at [rahulporika26/Taskbook](https://github.com/rahulporika26/Taskbook). |
| Private GitHub hosting | PASS | GitHub confirmed private visibility. At upload, local and remote `main` matched at `8f7e5e6342230275a154e13f7e0523679f539667`. All 23 uploaded files matched the approved local versions. |
| Assessor access and final submission | PENDING | The assessor has not been invited and the assessment has not been submitted. |

## Optional bonuses

| Optional feature | Status |
|---|---|
| Pagination or infinite scrolling | PASS — Chrome searched 13 tasks, filtered to 12 open and 11 high-priority open tasks, navigated both directions, and removed the final item on page two. The UI returned to page one with 10 tasks. Backend tests covered invalid bounds, Redis page contents, invalidation, ownership and search on both fields. |
| Priority levels and sorting or filtering | PASS — Low, Medium and High supported. Chrome created High, edited to Low and verified badges. Tests checked Medium for a document without the field, invalid enum rejection, priority filtering and preservation through updates in MongoDB and Elasticsearch. |
| Profile updates | PASS — authenticated name, email and password changes verified through HTTP and Chrome. |
| Due dates and reminders | PASS — optional local date and time input, user-specific schedule, in-app due-soon and overdue notifications, dismissal and completed-task suppression verified. |
| Redis rate limiting | PASS — the test primed a disposable user's Redis counter at 99, observed success at 100, HTTP 429 and Retry-After on the next request, success for a different account and recovery after shortened expiry. Login and registration use the same middleware with separate IP counters. Their normal flows were exercised without exhausting the shared IP budget. |

The invitation email specifies a two-day submission deadline. Deadline compliance and early-submission points depend on the invitation receipt and final submission times. The GitHub upload does not count as submission. The PDF contains no explicit AI assistance restriction. The README discloses assistance.

## Reproduce and interpret

Follow README.md to start the three services, API and frontend. Run npm.cmd run build, npm.cmd test, npm.cmd run browser and npm.cmd audit. The tests use temporary data. The restart check and secret review were separate manual verification steps.

Local development only. Database ports bind to loopback without database authentication. Use a single API instance. Retry timers are in memory and do not survive an API restart. This single-node Elasticsearch setup has no replica. Large searches accumulate matching IDs, and the schedule reads all open dated tasks for the signed-in user. The 1,001-record check is not a load test.

Notifications require an open, signed-in app and use the device clock. Background tabs can delay alerts. The app has no email verification or forgotten-password service. Browser coverage is limited to Chrome with emulated viewport widths. No production deployment or penetration testing was performed.
