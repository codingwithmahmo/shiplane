# Go-live on your own laptop (no cloud account needed)

Use this if you can't get a free cloud VM (for example Oracle "Out of capacity").
The course guidelines allow a local cluster ("Minikube / Kind / K3s locally").

How it works:

```
git push → GitHub Actions (lint, test, build, Trivy, push to ghcr.io)
        → deploy job runs on YOUR LAPTOP (self-hosted runner)
        → K3s cluster in Docker on your laptop (k3d)
        → Cloudflare tunnel gives evaluators a public https:// link
```

**Needs:** Windows 10/11, about **15 GB free disk**, **8 GB RAM or more**. Your laptop must be on and online during the demo.

---

## Step 1. Install Docker Desktop and Ubuntu (20 min, once)

1. Install **Docker Desktop**: <https://www.docker.com/products/docker-desktop/> (keep "Use WSL 2" ticked). Restart when asked, then open Docker Desktop once and accept the terms.
2. Open **PowerShell as Administrator** and run:
   ```powershell
   wsl --install -d Ubuntu-24.04
   ```
   When Ubuntu opens, choose a username and password (remember the password; `sudo` asks for it).
3. Docker Desktop → **Settings → Resources → WSL integration** → turn on **Ubuntu-24.04** → **Apply & restart**.

From now on, run commands in the **Ubuntu** app (Start menu → "Ubuntu"), not PowerShell.

## Step 2. Get a runner token from GitHub (1 min)

GitHub → repo **shiplane** → **Settings → Actions → Runners → New self-hosted runner** → choose **Linux**.
On that page, find the line `./config.sh --url ... --token XXXXXXXX`. Copy only the **token** (valid for 1 hour).

## Step 3. Create the cluster and install the runner (10 min, once)

In **Ubuntu**:

```bash
git clone https://github.com/codingwithmahmo/shiplane.git
cd shiplane
bash scripts/local-cluster-setup.sh PASTE_YOUR_TOKEN_HERE
```

It installs kubectl, k3d and cloudflared, creates a K3s cluster called `shiplane`, and registers the runner.
GitHub → Settings → Actions → Runners should now list your runner (it says "Offline" until Step 5).

## Step 4. GitHub settings (5 min, once)

1. **Settings → Secrets and variables → Actions → Secrets** → add:
   - `GRAFANA_ADMIN_PASSWORD`: a password you choose
   - `WEBHOOK_TOKEN`: any random text
   (No `KUBECONFIG` secret is needed for the laptop setup.)
2. **Variables** tab → add `DEPLOY_RUNNER` = `self-hosted`
3. Make the container image public: your GitHub profile → **Packages → shiplane → Package settings → Change visibility → Public**.
4. Safety for a public repo with a runner on your laptop: **Settings → Actions → General → "Approval for running fork pull request workflows from contributors"** → choose **"Require approval for all external contributors"** → Save. That stops strangers' PRs from running code on your laptop.

## Step 5. Start it (every demo session)

In **Ubuntu**:

```bash
cd ~/shiplane
bash scripts/local-start.sh
```

It starts the cluster and the runner, and prints two public links:

```
App:      https://something.trycloudflare.com
Grafana:  https://something-else.trycloudflare.com
```

Keep this window open. The links change each time you run the script, so give evaluators the ones from the current session.

## Step 6. First deploy

GitHub → **Actions → CI/CD → Run workflow → main → Run workflow**.
The last job, **Deploy to Kubernetes**, runs on your laptop. When it's green, open the App link: the footer says **App Version: v1.0.0**.

Then do the live change test exactly as in the main guide: edit `src/app/version.js`, merge a PR, and watch the footer change.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Docker is not reachable` | Open Docker Desktop and wait until it says "Engine running"; check WSL integration (Step 1.3). |
| Deploy job stays "Queued" / "Waiting for a runner" | `local-start.sh` isn't running, or the runner isn't registered (repeat Step 2 and 3 with a new token). |
| Pods `ImagePullBackOff` | Make the ghcr.io package public (Step 4.3). |
| Links don't open | Restart `local-start.sh`; Cloudflare quick tunnels sometimes take 20 to 30 seconds. |
| See what's running | `kubectl get pods -A` |

**When the project is over:** `k3d cluster delete shiplane`, remove the runner in GitHub (Settings → Actions → Runners → ⋯ → Remove), and uninstall Docker Desktop if you want the disk space back.
