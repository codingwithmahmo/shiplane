#!/usr/bin/env bash
# Run this ON YOUR CLOUD VM (Ubuntu 22.04/24.04), not on your laptop:
#   curl -fsSL https://raw.githubusercontent.com/codingwithmahmo/shiplane/main/scripts/k3s-install.sh | bash
# It opens the firewall, installs K3s, and prints the kubeconfig to paste into the GitHub secret KUBECONFIG.
set -euo pipefail

PUBLIC_IP="${PUBLIC_IP:-$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)}"
echo "==> Public IP: ${PUBLIC_IP}"

echo "==> Opening ports 80 (app), 443, 6443 (Kubernetes API for GitHub Actions), 30300 (Grafana)"
# Oracle Cloud Ubuntu images ship iptables rules that reject everything except SSH.
sudo iptables -I INPUT 1 -p tcp -m multiport --dports 80,443,6443,30300 -j ACCEPT
# Let pods and services talk to the node, and stop Oracle's FORWARD reject rule breaking pod networking.
sudo iptables -I INPUT 1 -s 10.42.0.0/16 -j ACCEPT
sudo iptables -I INPUT 1 -s 10.43.0.0/16 -j ACCEPT
sudo iptables -D FORWARD -j REJECT --reject-with icmp-host-prohibited 2>/dev/null || true
if command -v netfilter-persistent >/dev/null 2>&1; then
  sudo netfilter-persistent save
fi

echo "==> Installing K3s"
curl -sfL https://get.k3s.io | sudo INSTALL_K3S_EXEC="server --tls-san ${PUBLIC_IP} --write-kubeconfig-mode 644" sh -

echo "==> Waiting for the node to be Ready"
for _ in $(seq 1 60); do
  if sudo k3s kubectl get nodes 2>/dev/null | grep -q ' Ready'; then break; fi
  sleep 5
done
sudo k3s kubectl get nodes -o wide

# kubeconfig that points at the public IP instead of 127.0.0.1
sed "s/127.0.0.1/${PUBLIC_IP}/" /etc/rancher/k3s/k3s.yaml > "${HOME}/shiplane-kubeconfig.yaml"
chmod 600 "${HOME}/shiplane-kubeconfig.yaml"

cat <<MSG

==================================================================
K3s is ready.

1. Copy EVERYTHING between the two lines below into a GitHub repository
   secret named KUBECONFIG (Settings > Secrets and variables > Actions):
------------------------------------------------------------------
$(base64 -w0 "${HOME}/shiplane-kubeconfig.yaml")
------------------------------------------------------------------
2. Add a repository VARIABLE named APP_URL with value: http://${PUBLIC_IP}
3. Your app will be at     http://${PUBLIC_IP}
   Grafana will be at      http://${PUBLIC_IP}:30300
==================================================================
MSG
