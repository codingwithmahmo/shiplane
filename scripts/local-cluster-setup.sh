#!/usr/bin/env bash
# One-time setup of a LOCAL Kubernetes (K3s via k3d) cluster on your laptop, for ShipLane.
# Run inside Ubuntu on WSL (Windows) or any Linux/macOS terminal, with Docker running.
#
#   bash scripts/local-cluster-setup.sh <GITHUB_RUNNER_TOKEN>
#
# <GITHUB_RUNNER_TOKEN>: GitHub repo > Settings > Actions > Runners > New self-hosted runner,
# copy the value after "--token" on that page. It is valid for 1 hour.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/codingwithmahmo/shiplane}"
RUNNER_VERSION="${RUNNER_VERSION:-2.339.1}"
K3D_VERSION="${K3D_VERSION:-v5.9.0}"
K3S_IMAGE="${K3S_IMAGE:-rancher/k3s:v1.33.6-k3s1}"
TOKEN="${1:-}"

need() { command -v "$1" >/dev/null 2>&1; }

echo "==> Checking Docker"
if ! docker info >/dev/null 2>&1; then
  echo "Docker is not reachable. Start Docker Desktop, and enable WSL integration for Ubuntu"
  echo "(Docker Desktop > Settings > Resources > WSL integration), then run this again."
  exit 1
fi

sudo apt-get update -qq
sudo apt-get install -y -qq curl ca-certificates tar >/dev/null

echo "==> Installing kubectl"
if ! need kubectl; then
  KVER=$(curl -fsSL https://dl.k8s.io/release/stable.txt)
  curl -fsSLo /tmp/kubectl "https://dl.k8s.io/release/${KVER}/bin/linux/amd64/kubectl"
  sudo install -m 0755 /tmp/kubectl /usr/local/bin/kubectl
fi

echo "==> Installing k3d ${K3D_VERSION}"
if ! need k3d; then
  curl -fsSLo /tmp/k3d "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/k3d-linux-amd64"
  sudo install -m 0755 /tmp/k3d /usr/local/bin/k3d
fi

echo "==> Installing cloudflared (free public URL tunnel)"
if ! need cloudflared; then
  curl -fsSLo /tmp/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
  sudo install -m 0755 /tmp/cloudflared /usr/local/bin/cloudflared
fi

echo "==> Creating the K3s cluster 'shiplane' (app on localhost:80, Grafana on localhost:30300)"
if ! k3d cluster list 2>/dev/null | grep -q '^shiplane'; then
  k3d cluster create shiplane \
    --image "${K3S_IMAGE}" \
    -p "80:80@loadbalancer" \
    -p "30300:30300@server:0" \
    --wait
fi
kubectl config use-context k3d-shiplane
kubectl get nodes -o wide

if [ -n "${TOKEN}" ]; then
  echo "==> Installing the GitHub Actions self-hosted runner"
  mkdir -p "${HOME}/actions-runner" && cd "${HOME}/actions-runner"
  if [ ! -f ./config.sh ]; then
    curl -fsSLo runner.tgz "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz"
    tar xzf runner.tgz && rm runner.tgz
    sudo ./bin/installdependencies.sh >/dev/null
  fi
  ./config.sh --unattended --replace \
    --url "${REPO_URL}" --token "${TOKEN}" \
    --name "$(hostname)-shiplane" --labels shiplane-local --work _work
else
  echo "==> No runner token given: skipping the GitHub runner. Re-run with the token to add it."
fi

cat <<MSG

==================================================================
Local cluster is ready.
Next: bash scripts/local-start.sh
  (starts the runner and prints your public app and Grafana URLs)
==================================================================
MSG
