# Taskbook final technical verification

Scope covers the six-page KoderTroop full-stack assessment. PASS means the listed behavior was observed or the source was inspected as indicated. FAIL includes outstanding deliverables. Optional features are scored separately. This is a local engineering review, not a prediction of the assessor's score.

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
| Pagination or infinite scrolling | FAIL — absent |
| Priority levels and sorting or filtering | FAIL — absent |
| Profile updates | FAIL — absent |
| Due dates and reminders | FAIL — absent |
| Redis rate limiting | FAIL — absent |

The three-day window and early-submission points depend on the invitation receipt and eventual submission times. Neither can be graded from the workspace. The PDF contains no explicit AI assistance restriction. The README discloses assistance.

## Reproduce and interpret

Follow README.md to start the three services, API and frontend. Run npm.cmd run build, npm.cmd test, npm.cmd run browser and npm.cmd audit. The tests use temporary data. The restart check and secret review were separate manual verification steps.

Local use only. Database ports bind to loopback without database authentication. The Elasticsearch index has no replica on this single node. Search returns up to 1,000 hits. The cache read guard assumes a single API process. Writes across services are separate operations, so an outage can require manual repair. No load, outage-recovery or production deployment testing was performed.
