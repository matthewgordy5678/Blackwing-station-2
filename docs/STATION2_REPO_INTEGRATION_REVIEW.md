# Station 2 integration review

This branch preserves the existing app and its data. It is a candidate, not a deployed release.

## Verification still required
- Run npm ci, npm run lint, npm test, npm run build, and npm start in an isolated environment after resource guards permit. Check authenticated and unauthorized requests and stop the test server afterwards.
- Verify the existing app's Firebase owner sign-in, Firestore rules, all existing routes and mobile behavior.
- Verify backup and restore before changing the hosted service.

## Persistent data
Set STATION_STATE_DIR to an existing absolute directory on a verified durable volume. Back up and migrate the complete existing data directory first. The directory setting alone does not establish durability. Confirm restart and rollback recovery with the actual hosting provider. Do not place secrets in the repository.

## Optional Nexus gateway
The gateway is disabled unless STATION_GATEWAY_STORAGE_DIR names an existing absolute private directory. Configure a distinct server-side CHATGPT_GATEWAY_TOKEN of at least 32 characters. Provision a dedicated PC sync agent token with only gateway:execute; it expires after 24 hours. Configure the PC poller with STATION_GATEWAY_EXECUTOR_TOKEN, an owner-issued scoped Nexus token for the chatgpt identity in BLACKWING_NEXUS_AGENT_TOKEN, and STATION_GATEWAY_JOURNAL_DIR pointing to an existing private directory. The poller uses outbound HTTPS and loopback Nexus only. Never copy tokens into source or chat.

The existing OpenAPI ChatGPT integration remains available. A real authenticated exchange and recipient reply are required to verify connectivity. Gateway configuration and background service installation remain owner-controlled. No paid fallback is enabled by this change.

## Review
The repository was exported separately from the canonical repository. Do not replace the whole tree or copy private data. Preserve existing AI Mesh, Firebase, deployment, and project state. The candidate includes strict approval values, protected approval state, worker eligibility checks, and a scoped gateway. Reconcile any outstanding differences before publishing the existing AI Studio project.
