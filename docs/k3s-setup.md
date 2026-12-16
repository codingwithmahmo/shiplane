# Go-live guide: from this repo to a live URL

This is everything **you** have to do by hand. It takes about 1 to 2 hours, most of it waiting.
Do the steps in order. Every command block is copy-paste.

| You will end up with | Where |
|---|---|
| Live app | `http://<VM_PUBLIC_IP>` |
| Grafana dashboard (public, read-only) | `http://<VM_PUBLIC_IP>:30300` |
| CI/CD pipeline | GitHub → **Actions** tab |

---

## Step 1. Make the repository public and protect `main` (5 min)

1. GitHub → your repo → **Settings → General → Danger Zone → Change visibility → Public**.
   (The brief asks for a public repo, and public repos get free Actions minutes and free ghcr.io storage.)
2. **Settings → Branches → Add branch ruleset** (or "Add classic branch protection rule"):
   - Branch name pattern / target: `main`
   - ✅ Require a pull request before merging
   - ✅ Require status checks to pass → add **Lint and unit test** and **Build, scan and push image** (they appear after the pipeline has run once)
   - ✅ Block force pushes
   - Save.

> Solo tip: as the only member you can't approve your own PR. Set "Required approvals" to **0**, so a PR is still required but you can merge it yourself.

## Step 2. Create a free cloud VM (20 to 40 min)

**Recommended: Oracle Cloud Always Free** (4 ARM cores + 24 GB RAM free forever).

1. Sign up at <https://www.oracle.com/cloud/free/>. A card is needed for identity checks; Always Free resources are not charged.
2. Console → **Compute → Instances → Create instance**.
   - **Image:** Canonical Ubuntu 24.04
   - **Shape:** Change shape → Ampere → **VM.Standard.A1.Flex**, 2 OCPU, 12 GB memory (still free)
   - **Networking:** keep the default VCN, make sure **Assign a public IPv4 address** is on
   - **SSH keys:** "Generate a key pair for me" → **download the private key** (keep it safe)
   - Create. Copy the **Public IP address** when it's Running.
3. Open the firewall in Oracle's network (this is separate from the VM's own firewall):
   Instance page → **Subnet** link → **Default Security List** → **Add Ingress Rules**, one rule per port, Source CIDR `0.0.0.0/0`, IP protocol TCP:

   | Destination port | Why |
   |---|---|
   | 80 | The app |
   | 443 | HTTPS (optional) |
   | 6443 | Kubernetes API, so GitHub Actions can deploy |
   | 30300 | Grafana |

> "Out of capacity" for A1? Try another Availability Domain, try again later, or use any other Ubuntu VM with at least 2 vCPU / 4 GB RAM (Azure for Students, Google Cloud free trial, etc.). Everything below works the same.

## Step 3. Install K3s on the VM (5 min)

From your laptop (Windows: use PowerShell; on Mac/Linux: Terminal):

```bash
# Windows PowerShell may first need: icacls .\ssh-key.key /inheritance:r /grant:r "$($env:USERNAME):(R)"
ssh -i path/to/ssh-key.key ubuntu@<VM_PUBLIC_IP>
```

Then **on the VM**:

```bash
curl -fsSL https://raw.githubusercontent.com/codingwithmahmo/shiplane/main/scripts/k3s-install.sh | bash
```

(If this PR isn't merged yet, use `.../shiplane/claude/project-thread-avac29/scripts/k3s-install.sh` instead.)

The script opens the VM firewall, installs K3s, and at the end prints:
- a long base64 string (your kubeconfig), and
- your app and Grafana URLs.

Check it worked:

```bash
sudo k3s kubectl get nodes        # STATUS should be Ready
```

## Step 4. Add secrets and variables to GitHub (5 min)

GitHub → repo → **Settings → Secrets and variables → Actions**.

**Secrets** tab → **New repository secret**, three times:

| Name | Value |
|---|---|
| `KUBECONFIG` | The long base64 string the script printed (everything between the two lines) |
| `GRAFANA_ADMIN_PASSWORD` | A strong password you choose for Grafana's `admin` user |
| `WEBHOOK_TOKEN` | Any random string, e.g. the output of `openssl rand -hex 16` |

**Variables** tab → **New repository variable**:

| Name | Value |
|---|---|
| `APP_URL` | `http://<VM_PUBLIC_IP>` (no trailing slash) |

Nothing secret is ever committed to Git: the pipeline turns these into Kubernetes Secrets at deploy time.

## Step 5. First deploy (10 min)

1. Merge the ShipLane PR into `main`. This starts the pipeline: **Actions** tab → **CI/CD**.
2. The **first** run will push the image and then the deploy step will most likely fail with `ImagePullBackOff`,
   because new ghcr.io packages are private. Fix it once:
   - GitHub → your profile → **Packages → shiplane → Package settings → Change visibility → Public**.
   - Back in **Actions**, open the failed run → **Re-run failed jobs**.
3. When the run is green, open `http://<VM_PUBLIC_IP>`. You should see the ShipLane dashboard with
   **App Version: v1.0.0** in the footer, and `http://<VM_PUBLIC_IP>/health` returns it as JSON.
4. Open `http://<VM_PUBLIC_IP>:30300`. The **ShipLane Overview** dashboard is the home page. Log in as `admin` with your `GRAFANA_ADMIN_PASSWORD` if you want to edit.

## Step 6. Rehearse the live verification (5 min)

Do this once before the evaluation, then put it back (or keep moving forward to v1.0.2, etc.).

```bash
git checkout main && git pull
git checkout -b feature/live-change
# Edit src/app/version.js:  const APP_VERSION = 'v1.0.1 - Live Change Verified';
git commit -am "Bump version to v1.0.1 - Live Change Verified"
git push -u origin feature/live-change
```

Open a PR, wait for the checks, merge. In about 3 to 5 minutes the **deploy** job finishes and the footer on the live URL shows **App Version: v1.0.1 - Live Change Verified**, with no downtime (2 pods, rolling update).

## Step 7. Make the alert fire for the demo (optional, 3 min)

```bash
# On your laptop. Sends normal traffic plus errors for ~3 minutes.
for i in $(seq 1 400); do curl -s -o /dev/null http://<VM_PUBLIC_IP>/api/projects; curl -s -o /dev/null http://<VM_PUBLIC_IP>/api/chaos; sleep 0.4; done
```

The 5xx panel goes red, and after 2 minutes the alert `ShipLaneHigh5xxErrorRate` shows as **Firing** in Grafana → **Alerting → Alert rules** (and in Prometheus at `http://<VM_PUBLIC_IP>:30090/alerts` if you also opened port 30090).

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Deploy job: `Unable to connect to the server` / timeout | Port 6443 isn't open: check the Oracle Security List (Step 2.3) and that the script ran without errors. |
| Deploy job: `x509: certificate is valid for 127.0.0.1, not <IP>` | Re-run the install script; it adds the public IP to the certificate (`--tls-san`). |
| Pods stuck in `ImagePullBackOff` | Make the ghcr.io package public (Step 5.2). |
| App URL times out but pods are Running | Port 80 not open in the Security List, or run `sudo iptables -L INPUT -n | head` on the VM and re-run the script. |
| Grafana shows "No data" for CPU per pod | Wait 1 to 2 minutes after the first deploy; Prometheus scrapes every 15 s. |
| Trivy step fails | A new HIGH/CRITICAL CVE with a fix appeared. Re-run (the base image gets patched often), or bump `node:22-alpine`. |

Useful commands on the VM:

```bash
sudo k3s kubectl get pods -A
sudo k3s kubectl -n shiplane rollout history deployment/shiplane
sudo k3s kubectl -n shiplane logs -l app=shiplane --tail=50
```
