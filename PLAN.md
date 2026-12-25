# KoderTroop implementation plan

Build a private to-do list. A person signs up, signs in, writes tasks and finds them again. Two people can use the same app without seeing or changing each other's work.

The deadline is three days from receipt of the link. Check your invitation for the exact time and any separate AI rules. Earlier submission earns extra points. The six-page PDF gives no explicit AI policy. Review and understand any assisted work and disclose it honestly.

## Phase 1 — tools, storage and identity

1. Open this folder in VS Code. Use Terminal → New Terminal for PowerShell. Install Git for history, Node.js LTS with npm for JavaScript and Docker Desktop with Linux containers for the three data services. Verify each tool before starting.
2. Initialize Git and exclude secrets, dependencies, build output and the assessment PDF. Keep setup instructions in README.md and local service settings in compose.yaml.
3. Start MongoDB for permanent records, Redis for temporary lists and Elasticsearch for keyword lookup. Keep service ports local. Verify connectivity.
4. Use server/ for Express and Apollo Server. Separate models, authentication, task logic and GraphQL. Store users with unique normalized emails and hashed passwords. Implement REST registration and login. Issue a signed expiring JWT on login. Derive identity from that token on every task request.
5. Model each Task in Mongoose with title and description strings, completed boolean, userId referencing User by ObjectId, and createdAt and updatedAt dates. Reject invalid input. Check duplicate registration, bad credentials and missing tokens.

## Phase 2 — tasks and interface

1. GraphQL queries read information. getTasks checks the user's Redis entry first. On a miss read MongoDB and save the result for 600 seconds. searchTasks matches title or description in Elasticsearch with an owner filter.
2. GraphQL mutations change information. createTask, updateTask and deleteTask write MongoDB, invalidate that user's cache and synchronize the search index using the task ID. Scope updates and deletes by both ID and owner. Test with two accounts and handle missing records and service failures.
3. Use client/ for React with Vite, React Context for login state and Apollo Client for GraphQL. Build registration, login and a responsive task screen. Include add, edit, complete, reopen, delete, keyword search and all/open/completed filters. Show validation, loading, empty and error states. Clear private state on sign-out.

## Phase 3 — verification and handoff

1. Run integration tests against real services. Check cache hits, expiry and invalidation, both search fields, edits, deletion and cross-account isolation. Build the frontend. Check narrow and wide screens and restart to confirm persistence.
2. Rehearse the README from a clean checkout. Explain library choices, environment variables, Redis and Elasticsearch setup and troubleshooting. Review readable modern JavaScript, component boundaries, error handling and secrets before committing.
3. Share the repository with the assessor through GitHub or another version control host. Confirm they can access it.

## Bonus progress

Pagination, priority filtering and Redis rate limiting were implemented before profile work. The optional profile feature covers name, email and password. The following profile steps were completed locally.

1. Save the pre-profile source as Git tag `taskbook-before-profile`. Record aggregate checksums to check existing data after tests.
2. Add optional name and session-version fields with defaults for existing accounts. Preserve user IDs and task references.
3. Protect profile reads and updates with JWT authentication, account-scoped rate limits, field validation, unique email enforcement and current-password checks for sensitive changes. Reject superseded sessions on both APIs.
4. Add a responsive React profile dialog with separate password confirmation, feedback and a return to the task list.
5. Test existing and new functionality, account isolation, session revocation, Chrome layout, build, dependency audit and data preservation. Results are in VERIFICATION.md.

The fifth bonus adds optional due dates, a private schedule and in-app notifications one hour before the deadline and at expiry. See README.md for the workflow and VERIFICATION.md for test results. For final handoff, share the hosted repository link with the assessor and confirm they can access it.
