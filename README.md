# ShipLane · Push Code, Ship Instantly

[![CI/CD](https://github.com/codingwithmahmo/shiplane/actions/workflows/cicd.yml/badge.svg)](https://github.com/codingwithmahmo/shiplane/actions/workflows/cicd.yml)

ShipLane is a push-to-deploy service for small software houses: connect a Git repo, and every push is built, tested, scanned and deployed automatically, with one-click rollback.
This repository is the **Phase-2 DevOps MVP**: a small product (dashboard + REST API) delivered through a complete, free-tier DevOps pipeline.

| Deliverable | Link |
|---|---|
| Live app | https://cons-deeply-examine-weapon.trycloudflare.com |
| Grafana dashboard (public, read-only) | https://wizard-involved-anaheim-minimal.trycloudflare.com |
| Architecture diagram | [docs/images/architecture.png](docs/images/architecture.png) |
| Go-live guide (K3s on Oracle Cloud) | [docs/k3s-setup.md](docs/k3s-setup.md) |
| Go-live guide (K3s on your laptop, no cloud needed) | [docs/local-setup.md](docs/local-setup.md) |
| Demo video script | [docs/demo-script.md](docs/demo-script.md) |
| Exported Grafana dashboard JSON | [monitoring/grafana/dashboards/shiplane.json](monitoring/grafana/dashboards/shiplane.json) |

> **Note:** the live links are free Cloudflare quick-tunnel URLs from the team's laptop K3s cluster. They change every time `scripts/local-start.sh` runs, and they are only up while that script is running.


![ShipLane architecture](docs/images/architecture.png)

## Tech stack (100% free tier)

| Layer | Tool |
|---|---|
| Source control & CI/CD | GitHub, GitHub Actions |
| App | Node.js 22, Express 5, prom-client |
| Container | Docker multi-stage build, non-root, `node:22-alpine` |
| Registry | GitHub Container Registry (`ghcr.io`), tags `latest` + `sha-<commit>` |
| Security scan | Trivy (fails the build on fixable HIGH/CRITICAL CVEs) |
| Orchestration | Kubernetes (K3s) on an Oracle Cloud Always Free VM, Traefik ingress |
| Metrics | Prometheus + node-exporter + kubelet/cAdvisor |
| Logs | Loki + Promtail |
| Dashboards & alerts | Grafana (provisioned dashboard), Prometheus alert rules |

## Repository layout

```
.
├── src/                    # Application (Node.js)
│   ├── app/                # server, routes, metrics, logger, in-memory store
│   │   └── version.js      # ← the "App Version" string used for live CI/CD verification
│   ├── public/             # dashboard UI (HTML/CSS/JS, no build step)
│   └── tests/              # unit tests (node:test + supertest)
├── docker/Dockerfile       # multi-stage, non-root image
├── docker-compose.yml      # whole stack locally: app + Prometheus + Loki + Promtail + Grafana
├── k8s/                    # Namespace, ConfigMap, Secret (example), Deployment, Service, Ingress
├── monitoring/             # Prometheus, Loki, Promtail, Grafana configs + K8s manifests
├── .github/workflows/cicd.yml
├── scripts/k3s-install.sh  # one-shot K3s install for the VM
└── docs/                   # architecture diagram, go-live guide, demo script, screenshots
```

## Run it locally

Requirements: Docker Desktop (or Docker Engine with Compose v2).

```bash
git clone https://github.com/codingwithmahmo/shiplane.git
cd shiplane
docker compose up --build
```

| Service | URL |
|---|---|
| ShipLane app | <http://localhost:3000> |
| Grafana (admin / admin) | <http://localhost:3001> |
| Prometheus | <http://localhost:9090> |
| Loki API | <http://localhost:3100> |

App only, without Docker (Node.js 22+):

```bash
cd src
npm ci
npm run lint
npm test
npm start          # http://localhost:3000
```

## Deploy to Kubernetes

The pipeline deploys automatically on every merge to `main`, either to a cloud VM (**[docs/k3s-setup.md](docs/k3s-setup.md)**) or to a K3s cluster on a laptop through a self-hosted runner and a Cloudflare tunnel (**[docs/local-setup.md](docs/local-setup.md)**).

Manual deploy, if you ever need it:

```bash
kubectl apply -f k8s/namespace.yaml -f monitoring/k8s/namespace.yaml
kubectl -n shiplane create secret generic shiplane-secrets --from-literal=WEBHOOK_TOKEN=<token>
kubectl -n monitoring create secret generic grafana-admin --from-literal=password=<password>
kubectl apply -k monitoring/
kubectl apply -k k8s/
```

### Kubernetes objects

| File | What it does |
|---|---|
| `k8s/deployment.yaml` | 2 replicas; rolling update with `maxUnavailable: 0` (zero downtime); startup, readiness (`/ready`) and liveness (`/health`) probes; CPU/memory requests and limits; non-root, read-only root filesystem, all capabilities dropped; `preStop` delay for clean connection draining; Prometheus scrape annotations |
| `k8s/service.yaml` | ClusterIP Service on port 80 |
| `k8s/ingress.yaml` | Traefik Ingress, public on the VM's port 80 |
| `k8s/configmap.yaml` | Non-secret settings (`APP_ENV`, `LOG_LEVEL`, `CHAOS_ENABLED`) |
| `k8s/secret.example.yaml` | Shape of the Secret only. The real one is created by the pipeline from GitHub Secrets |
| `k8s/kustomization.yaml` | Ties it together; the pipeline sets the image tag to `sha-<commit>` |

## CI/CD pipeline

`.github/workflows/cicd.yml` runs on every push and merged PR to `main` (and on PRs, without pushing or deploying):

```
lint → unit test → docker build → Trivy scan → push to ghcr.io → deploy to K3s → smoke test
```

| Job | Details |
|---|---|
| Lint and unit test | `npm ci`, ESLint, 16 unit tests |
| Build, scan and push | Buildx multi-stage build; Trivy scan (HIGH/CRITICAL, fixable) fails the build; on `main` pushes a multi-arch (amd64 + arm64) image tagged `latest` and `sha-<short-commit>` |
| Deploy | Writes kubeconfig from the `KUBECONFIG` secret; creates K8s Secrets from GitHub Secrets; applies the monitoring stack and the app with the new SHA tag; waits for `rollout status`; **rolls back automatically** if the rollout fails; then checks `APP_URL/health` reports the version in `src/app/version.js` |

All third-party actions are pinned to commit SHAs. Required repository secrets: `KUBECONFIG`, `GRAFANA_ADMIN_PASSWORD`, `WEBHOOK_TOKEN`. Repository variable: `APP_URL`.

### Live verification protocol

1. The UI footer and `GET /health` show **`App Version: v1.0.0`**.
2. Change `src/app/version.js` to `'v1.0.1 - Live Change Verified'` and merge a PR to `main`.
3. Watch Actions: lint → test → build → scan → push → deploy.
4. Refresh the live URL: the footer shows **`App Version: v1.0.1 - Live Change Verified`**, with no manual restart and no downtime.

The unit tests compare against the constant in `version.js`, so changing the version never breaks the build.

## Observability

| Requirement | Implementation |
|---|---|
| `/metrics` endpoint | `http_requests_total{method,route,status_code}`, `http_request_duration_seconds` histogram, `shiplane_deployments_total`, `shiplane_app_info{version}`, plus Node.js process metrics |
| Scraping | Prometheus scrapes app pods (annotation-based discovery), pod/container metrics (kubelet cAdvisor) and node metrics (node-exporter) |
| Centralized logs | App writes JSON logs to stdout; Promtail ships every pod's stdout/stderr to Loki |
| Dashboard | **ShipLane Overview** (auto-provisioned): live version, request rate, P50/P95/P99 latency, 5xx error rate, status codes, CPU and memory (process, pod, node), live Loki log stream with a search box, errors-only log panel |
| Alert | `ShipLaneHigh5xxErrorRate`: 5xx responses above **5% for 2 minutes**. Also `ShipLaneDown` and `ShipLaneHighP95Latency` |

To demo the alert, `GET /api/chaos` returns HTTP 500 on purpose while `CHAOS_ENABLED=true`.

Screenshot from a local run (`docker compose up`), with test traffic and the 5xx alert firing:

![Grafana dashboard](docs/images/grafana-dashboard.png)

## API documentation

Base URL: `http://<host>` (port 3000 locally). All responses are JSON unless noted.

| Method | Path | Description | Success |
|---|---|---|---|
| GET | `/` | Dashboard UI (HTML). Footer shows `App Version: …` | 200 |
| GET | `/health` | Liveness + version: `{"status":"ok","version":"App Version: v1.0.0","appVersion":"v1.0.0","environment":"production","uptimeSeconds":42}` | 200 |
| GET | `/ready` | Readiness probe: `{"status":"ready"}` | 200 |
| GET | `/metrics` | Prometheus metrics (text format) | 200 |
| GET | `/api/version` | `{"version":"v1.0.0","label":"App Version: v1.0.0"}` | 200 |
| GET | `/api/projects` | List connected projects | 200 |
| POST | `/api/projects` | Connect a project. Body: `{"name":"client-portal","repo":"acme/portal","branch":"main"}` | 201 / 400 |
| GET | `/api/projects/:id` | One project with its deployment history | 200 / 404 |
| POST | `/api/projects/:id/deploy` | Run a (simulated) pipeline and make it live. Optional body `{"commit":"abc1234"}` | 201 / 404 |
| POST | `/api/projects/:id/rollback` | Roll back to the previous deployment | 200 / 400 / 404 |
| GET | `/api/deployments` | All deployments, newest first | 200 |
| POST | `/api/webhooks/push` | Git push webhook. Header `x-shiplane-token: <WEBHOOK_TOKEN>`, body `{"repo":"owner/name","branch":"main","commit":"abc1234"}` | 201 / 401 / 404 / 503 |
| GET | `/api/chaos` | Returns 500 on purpose (only when `CHAOS_ENABLED=true`), for alert demos | 500 / 404 |

Example:

```bash
curl -s -X POST http://localhost:3000/api/projects \
  -H 'Content-Type: application/json' \
  -d '{"name":"client-portal","repo":"acme/portal"}'
curl -s -X POST http://localhost:3000/api/projects/2/deploy
```

## Security

- No secrets in Git. Kubernetes Secrets are created by the pipeline from GitHub repository secrets; `.gitignore` blocks kubeconfig and `.env` files.
- Container runs as uid 1000, read-only root filesystem, no Linux capabilities, `seccomp: RuntimeDefault`.
- Runtime image has no npm/yarn, is patched with `apk upgrade`, and is scanned by Trivy on every build.
- `main` is protected: changes land only through reviewed pull requests with passing checks.

## Team

| Member | SAP ID | Contributions |
|---|---|---|
| Mahmood Khan | 56067 | Solo project: product idea, application, Docker, Kubernetes, CI/CD pipeline, monitoring stack, documentation and demo |
