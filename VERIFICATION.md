# Taskbook final technical verification

Scope covers the six-page KoderTroop full-stack assessment. PASS means the listed behavior was observed or the source was inspected as indicated. FAIL includes outstanding deliverables. Optional features are scored separately. This is a local engineering review, not a prediction of the assessor's score.

## Profile verification — 25 December 2026

Page 4 requests name, email and password editing. Local pre-profile tag `taskbook-before-profile` identifies commit `10bcb5f`. The source checkpoint excludes credentials and database contents. No migration or reset was run.

| Check | Result and observed evidence |
|---|---|
| Build | PASS — Vite compiled 316 modules in 2.61 seconds |
| Backend | PASS — npm.cmd test reported 8 passed and 0 failed, including three nested checks |
| Profile read and update | PASS — a temporary legacy document and JWT worked without new fields. Name was trimmed, email normalized and login succeeded with replacement credentials. |
| Access control | PASS — missing or invalid token returned 401. User ID, password hash and session version inputs were rejected with 400. The other account remained unchanged. Responses were checked against an allowed field list. |
| Validation | PASS — blank or overlong names, malformed email, short, reused and oversized passwords returned 400. Incorrect current password returned 403. Duplicate email returned 409 without applying the accompanying name edit. |
| Password and sessions | PASS — changed password matched a bcrypt hash with cost 12. Plaintext password fields were absent. Previous credentials and superseded JWTs failed. A replacement token still retrieved the original task. |
| Browser | PASS — 1 Chrome workflow passed, 0 failed. Changed name, email and password, checked wrong-password and confirmation feedback, verified the dialog at 320 pixels and signed back in to confirm the profile and task. |
| Regression | PASS — GraphQL task lifecycle, account isolation, cache expiry and invalidation, Elasticsearch updates, priority filtering, pagination, Redis HTTP 429 and recovery passed. |
| Local services and audit | PASS — MongoDB ping 1, Redis PONG, Elasticsearch green, npm audit reported zero known vulnerabilities. |
| Existing MongoDB data | PASS — before and after cleanup, the same 2 users and 11 tasks had matching collection checksums. SHA-256 prefixes were 304c6f40c69d4b44207a for users and f25c44645bf8fc1b84e5 for tasks. |

Limitations include no email ownership confirmation or forgotten-password recovery. Previously loaded pages may still display old data until a protected request is made. The separate profile rate limit was configured and used during testing without deliberately exhausting it. Browser coverage used Chrome viewport emulation. The earlier clean-install and container restart checks below were not repeated in the profile run.

## Earlier bonus verification — 25 December 2026

Before editing, the local tag `taskbook-before-bonuses` was created at commit `efd36b6`. It covers 18 reviewed project files. It excludes the environment secret, database contents, dependencies, builds and assessment PDF. The checkpoint contains source code only. No GitHub upload or submission occurred.

| Final check | Result |
|---|---|
| npm.cmd run build | PASS — Vite compiled 315 modules |
| npm.cmd test | PASS — 7 passed, 0 failed, including two nested integration checks |
| npm.cmd run browser | PASS — 1 Chrome workflow passed, 0 failed |
| Database checks | PASS — MongoDB ping returned 1, Redis returned PONG and Elasticsearch was green |
| npm.cmd audit | PASS — zero known vulnerabilities reported |

An initial test compared a full Redis entry with a partial GraphQL selection. The test now requests the same fields before comparing them. The final run above includes that correction. Tests used disposable accounts. Database restart, clean installation and the original secret review below were performed during the earlier baseline verification.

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
| Secret exposure review | PASS | Git exclusions verified. Scanned candidate files and compiled assets for the actual JWT secret and common token, credential URL and private key patterns. No matches. This is a scoped scan. |
| Dependency audit | PASS | Clean install and npm audit reported zero known vulnerabilities after updates. |
| Git initialization | PASS | Local repository initialized. No remote configured. |
| Hosted repository shared with assessor | FAIL | Intentionally deferred at user's request. No upload, sharing or submission performed. |

## Optional bonuses

| Optional feature | Status |
|---|---|
| Pagination or infinite scrolling | PASS — Chrome searched 13 tasks, filtered to 12 open and 11 high-priority open tasks, navigated both directions, and removed the final item on page two. The UI returned to page one with 10 tasks. Backend tests covered invalid bounds, Redis page contents, invalidation, ownership and search on both fields. |
| Priority levels and sorting or filtering | PASS — Low, Medium and High supported. Chrome created High, edited to Low and verified badges. Tests checked Medium for a document without the field, invalid enum rejection, priority filtering and preservation through updates in MongoDB and Elasticsearch. |
| Profile updates | PASS — authenticated name, email and password changes verified through HTTP and Chrome. |
| Due dates and reminders | FAIL — absent |
| Redis rate limiting | PASS — the test primed a disposable user's Redis counter at 99, observed success at 100, HTTP 429 and Retry-After on the next request, success for a different account and recovery after shortened expiry. Login and registration use the same middleware with separate IP counters. Their normal flows were exercised without exhausting the shared IP budget. |

The three-day window and early-submission points depend on the invitation receipt and eventual submission times. Neither can be graded from the workspace. The PDF contains no explicit AI assistance restriction. The README discloses assistance.

## Reproduce and interpret

Follow README.md to start the three services, API and frontend. Run npm.cmd run build, npm.cmd test, npm.cmd run browser and npm.cmd audit. The tests use temporary data. The restart check and secret review were separate manual verification steps.

Local use only. Database ports bind to loopback without database authentication. The Elasticsearch index has no replica on this single node. Search collects matching IDs in batches of 1,000 before MongoDB filtering and paging. Tests did not exercise multi-batch search or high-volume loads. The list cache read guard assumes a single API process. Writes across services are separate operations, so an outage can require manual repair. No outage-recovery or production deployment testing was performed.
