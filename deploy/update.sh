#!/usr/bin/env bash
# A Lunarya frissítése a VPS-en a GitHubról: Központ + weboldal.
# Használat: sudo -u lunarya /opt/lunarya/deploy/update.sh   (utána: sudo systemctl restart lunarya-kozpont)
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Letöltés a GitHubról"
git pull --ff-only

echo "==> Központ (felület)"
(cd kozpont/web && npm ci --no-audit --no-fund && npm run build)

echo "==> Központ (szerver)"
(cd kozpont/server && npm ci --omit=dev --no-audit --no-fund)

echo "==> Weboldal"
(cd weboldal && npm ci --no-audit --no-fund && npm run build)

echo
echo "Kész. A Központ újraindítása: sudo systemctl restart lunarya-kozpont"
