#!/usr/bin/env bash
# Build both contracts and put them on Stellar testnet. Never touches mainnet.
# Needs the Stellar CLI and a funded testnet identity (default: unused-testnet).
set -euo pipefail
cd "$(dirname "$0")/.."
SOURCE="${1:-unused-testnet}"
OUT=target/wasm32v1-none/release

stellar contract build --optimize
TOKEN=$(stellar contract deploy --quiet --network testnet --source-account "$SOURCE" --wasm "$OUT/practice_dollar.wasm")
APP=$(stellar contract deploy --quiet --network testnet --source-account "$SOURCE" --wasm "$OUT/unused.wasm" -- --token "$TOKEN")

cat > deployments/testnet.json <<JSON
{
  "network": "testnet",
  "unused": "$APP",
  "practiceDollar": "$TOKEN",
  "unusedWasmSha256": "$(shasum -a 256 "$OUT/unused.wasm" | cut -d' ' -f1)",
  "practiceDollarWasmSha256": "$(shasum -a 256 "$OUT/practice_dollar.wasm" | cut -d' ' -f1)"
}
JSON
cat deployments/testnet.json
