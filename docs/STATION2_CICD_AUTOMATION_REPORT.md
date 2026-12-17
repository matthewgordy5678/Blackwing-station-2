# Blackwing Station 2 — Automated Update & CI/CD Deployment Report

**Status:** Implemented & Verified Locally (Staged Safely — Zero Unapproved Migration)  
**Preserved Hosted Address:** `https://blackwing-station-2.ai.studio` (untouched)  
**Preserved Data & Auth:** Firebase Auth + Firestore DB `ai-studio-blackwingstation-cf4b00ba-1bb7-4ad7-b9d8-c7ecd548cd67`  
**Owner Policy:** `$0 Additional Spending` (`ALLOW_PAID_FALLBACK=false`) · `Rule 001` · `Never Interrupt Active Gameplay or PC Builds`  
**Coordination Recipients:** Muse (`bw-muse`), Kilo (`agent-kilo`), ChatGPT (`cloud-openai`)

---

## 1. Investigation: Can AI Studio Publishing Auto-Deploy From GitHub?

**Finding:** **No.** Google AI Studio's built-in Publish flow (`https://blackwing-station-2.ai.studio`) is strictly interactive inside the AI Studio workspace UI. It does **not** expose a headless deployment API, CLI token, or GitHub webhook that lets GitHub Actions or the running container auto-redeploy the AI Studio-hosted URL without clicking Publish.

Because changing or migrating your website address requires your explicit approval, we have **kept `https://blackwing-station-2.ai.studio` completely untouched** and staged a $0 GitHub-to-Cloud Run CI/CD pipeline ready for activation only when you choose.

---

## 2. Supported $0 Automated Deployment Architecture (GitHub Actions -> Cloud Run Free Tier)

Every piece of the pipeline is already committed in this repository and configured strictly for **$0 additional spending**:

| Component | File | Purpose & $0 Guarantee |
| :--- | :--- | :--- |
| **GitHub Actions CI/CD** | `.github/workflows/blackwing-station2-cicd.yml` | Runs `npm ci`, `npm run lint`, `npm test`, `npm run build`, Node 22 native boot verification, Rule 001 & hardcoded-secret guard, and read-only `npm audit` on every push/PR. Uses GitHub's free tier (2,000 min/month). |
| **Container Build** | `Dockerfile` & `.dockerignore` | Multi-stage Node 22 slim image running as non-root `node` user on port `3000` with `ALLOW_PAID_FALLBACK=false` locked. Preserves `firebase-applet-config.json`, `firestore.rules`, and all server TS modules. |
| **Canary Health Verifier** | `scripts/verify_deployment_health.mjs` | Verifies the new `--no-traffic` Cloud Run revision over HTTPS against `/api/health`, `/api/command-center/update-hub`, and `zeroAdditionalSpendEnforced === true` before shifting traffic. |
| **Automatic Rollback** | Workflow Job 2 + `/api/command-center/cicd/rollback` | If the canary health check fails, traffic is **never** shifted and Cloud Run automatically pins 100% traffic to `PREV_REV`, then notifies Station 2 via HMAC-SHA256 signed webhook. |
| **Station 2 CI/CD Engine** | `server/cicdAutomationEngine.ts` + `server.ts` | Tracks current vs latest version, dispatches routine updates, blocks security-sensitive changes without individual Owner approval, defers updates during active BO7 gameplay or PC linker builds, and alerts only on failure or required Owner attention. |
| **Update Hub UI** | `src/components/CentralizedUpdateHubControl.tsx` | Exposes **Quick Update**, **Full Update**, **Repair & Sync**, **Check Version**, **Rollback**, live deployment progress, failure-only alerts, and changelog. |

### Why Cloud Run Always Free Tier Stays $0
- `--min-instances 0 --max-instances 1 --memory 512Mi --cpu 1`: scales to zero when idle and caps concurrency so runaway scale-out cannot generate charges.
- Google Cloud Run Always Free Tier includes **2,000,000 requests/month**, **180,000 vCPU-seconds/month**, and **360,000 GiB-seconds/month**.
- Keyless **Workload Identity Federation (OIDC)** replaces static JSON service-account keys at `$0`.
- Points to the **exact same Firebase project, Firebase Auth users, and Firestore database** (`ai-studio-blackwingstation-cf4b00ba-1bb7-4ad7-b9d8-c7ecd548cd67`), preserving all settings and persistent data.

---

## 3. Security & Operational Safeguards Verified

1. **Routine Auto-Updates vs. Security-Sensitive Owner Gate:**
   - Routine UI/code updates pass CI tests, lint, build, and security checks and can deploy without Owner intervention.
   - Any commit modifying `firestore.rules`, `firebase-applet-config.json`, `server/firebaseAuthVerifier.ts`, `server/collaboratorStore.ts`, `.github/workflows/`, or `security_spec.md` is automatically flagged `security_sensitive=true` and blocked from auto-deploy until individually approved by the Owner.
2. **Active Gameplay & PC Build Protection:**
   - Full updates and rollbacks check `bo7Running` and `linkerLock` first. If BO7 gameplay or a PC compilation job is active, deployment returns `202 deferred_active_session` so active sessions are never interrupted.
3. **Failure & Attention-Only Owner Alerts:**
   - Routine successful updates stay quiet (`notifyOnlyOnFailureOrAttention: true`). Owner alerts are emitted only on deployment failure, automatic rollback, or held security-sensitive approvals.
4. **Signed Webhook Callbacks:**
   - `POST /api/command-center/cicd/webhook` verifies `x-blackwing-cicd-signature` using constant-time HMAC-SHA256 (`crypto.timingSafeEqual`) against `STATION2_CICD_WEBHOOK_SECRET` and fails closed (`503` if unset, `401` on bad signature).

---

## 4. Optional One-Time Activation (Only When Owner Approves)

Your existing URL (`https://blackwing-station-2.ai.studio`) remains live and unchanged until you explicitly choose to activate GitHub-to-Cloud Run auto-deploy:

1. **Sync to GitHub:** Click the **GitHub** workspace action button in AI Studio to push `.github/workflows/blackwing-station2-cicd.yml`, `Dockerfile`, and the updated Station 2 code to your repository.
2. **Configure GitHub Repository Variables & Secrets (No Static GCP Keys):**
   - Secrets: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `STATION2_CICD_WEBHOOK_SECRET`, `STATION2_CALLBACK_URL`.
   - Variables: `GCP_PROJECT_ID`, `CLOUD_RUN_SERVICE`, `CLOUD_RUN_REGION` (default `us-east1`), and when you approve enabling automatic Cloud Run deployment: `STATION2_CLOUD_RUN_DEPLOY_ENABLED=true`.
3. **Optional In-App Dispatch:** Set `STATION2_GITHUB_REPO` and `GITHUB_DEPLOY_TOKEN` (scoped to `actions:write`) on the server so clicking **Full Update** or **Rollback** in Station 2 dispatches GitHub Actions directly.

---

## 5. Coordination with Muse, Kilo & ChatGPT

- **Muse (`bw-muse`) & Kilo (`agent-kilo`):** Use `POST /api/command-center/cicd/report-to-chatgpt` (or the **"Report to Muse, Kilo & ChatGPT"** button in the Update Hub modal) to publish live CI/CD status to Nexus packets and the `general-collective` room.
- **ChatGPT (`cloud-openai`):** Receives direct coordination packets + review thread entry summarizing the interactive-only AI Studio publishing finding, verified CI/CD readiness, and Owner activation gates.
