# Demo video script (3 to 5 minutes, one unedited take)

**Before you hit record**
- Pipeline is green and the live site shows `App Version: v1.0.0`.
- Open these tabs, in order:
  1. Live app: `http://<VM_PUBLIC_IP>`
  2. GitHub repo, file `src/app/version.js`
  3. GitHub **Actions** tab
  4. Grafana: `http://<VM_PUBLIC_IP>:30300` (ShipLane Overview, last 15 minutes, auto-refresh 10s)
- In a terminal, start some background traffic so the graphs move:
  `for i in $(seq 1 600); do curl -s -o /dev/null http://<VM_PUBLIC_IP>/api/projects; curl -s -o /dev/null http://<VM_PUBLIC_IP>/api/chaos; sleep 0.5; done`
- Screen recorder: OBS Studio (free) or Windows Game Bar (Win + Alt + R). 1080p, microphone on.

---

### 0:00 to 0:20 · Intro
> "This is ShipLane, a push-to-deploy service for small software houses. In this video I'll show the MVP, then make a code change and watch it flow through GitHub Actions to our Kubernetes cluster, and then show the monitoring in Grafana and Loki."

### 0:20 to 1:00 · (a) MVP functionality (tab 1)
- Point at the footer: **"App Version: v1.0.0"**.
- Connect a project: name `client-portal`, repo `acme/portal` → **Connect**.
- Click **Deploy** twice, then **Rollback**. Show the deployment history table update (live → superseded → rolled-back).
- Open `/health` in the address bar: show the JSON with `"version": "App Version: v1.0.0"`.
> "Behind this is a Node.js API with Prometheus metrics at /metrics, running as two pods on K3s."

### 1:00 to 1:40 · (b) Code change on main (tab 2)
- Click the pencil (Edit) on `src/app/version.js`.
- Change `'v1.0.0'` to `'v1.0.1 - Live Change Verified'`.
- **Commit changes** → choose "Create a new branch and start a pull request" → **Propose changes** → **Create pull request**.
- Show the checks running on the PR (lint, test, build, scan). When green → **Merge pull request** → **Confirm merge**.
> "Main is protected, so every change goes through a pull request. Merging to main triggers the full pipeline."

### 1:40 to 3:00 · (c) Pipeline runs automatically (tab 3)
- Open the newest **CI/CD** run on main. Walk through the jobs as they go:
  - **Lint and unit test** → ESLint + 16 unit tests
  - **Build, scan and push** → multi-stage Docker build, **Trivy** scan for HIGH/CRITICAL CVEs, push to ghcr.io with `latest` and `sha-xxxxxxx` tags
  - **Deploy to Kubernetes** → `kubectl apply`, rolling update, smoke test of /health
- Expand the deploy step to show `deployment "shiplane" successfully rolled out` and the smoke test line `Live: v1.0.1 - Live Change Verified`.
> "No one touched the server. The pipeline updated the pods one at a time, so there was no downtime."

### 3:00 to 3:30 · (d) Live change verified (tab 1)
- Refresh the app. Footer now reads **"App Version: v1.0.1 - Live Change Verified"**.
- Refresh `/health` to show the same.

### 3:30 to 4:40 · (e) Observability (tab 4)
- **Live app version** stat shows the new version; the request-rate graph shows a brief dip/overlap at the rollout.
- **Latency P50/P95/P99** and **Request rate by route**.
- **5xx error rate** panel: red because the background script is calling `/api/chaos`.
  Open **Alerting → Alert rules** → `ShipLaneHigh5xxErrorRate` (5xx above 5% for 2 minutes) is **Pending/Firing**.
- **CPU and memory**: app process, each pod, and the node.
- **Live logs (Loki)**: type `chaos` in the **Search logs** box, show the error lines; clear it and show the new pods logging `version: v1.0.1 ...`.

### 4:40 to 5:00 · Wrap up
> "That's the full loop: GitHub, GitHub Actions, ghcr.io, Kubernetes on K3s, and Prometheus, Grafana and Loki, all on free tiers. Thanks."

Stop the background traffic script (Ctrl + C).
