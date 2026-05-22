#!/bin/bash
# deploy.sh — Deploy Dark Forest X1 to X1 Network
set -e

CLUSTER="${1:-https://rpc.mainnet.x1.xyz}"
KEYPAIR="${2:-~/.config/solana/id.json}"

echo "=== Dark Forest X1 — Deploy ==="
echo "Cluster:  $CLUSTER"
echo "Keypair:  $KEYPAIR"
echo ""

# Build if needed
if [ ! -f "target/deploy/darkforest_x1.so" ]; then
  echo "[1/3] Building program..."
  anchor build --no-idl
else
  echo "[1/3] Using existing build (run 'anchor build --no-idl' to rebuild)"
fi

# Show program ID
PROGRAM_ID=$(solana address -k target/deploy/darkforest_x1-keypair.json)
echo ""
echo "Program ID: $PROGRAM_ID"
echo ""

# Update Anchor.toml with the real cluster
echo "[2/3] Deploying to $CLUSTER..."
anchor deploy \
  --provider.cluster "$CLUSTER" \
  --provider.wallet "$KEYPAIR" \
  --program-keypair target/deploy/darkforest_x1-keypair.json

echo ""
echo "[3/3] Deploy complete!"
echo "Program ID: $PROGRAM_ID"
echo ""
echo "Next steps:"
echo "  1. Initialize a round: call initialize_round(round_id=1)"
echo "  2. Share the program ID so players can enter"
echo "  3. After 30 days, call finalize_round()"
echo "  4. Players call claim_prize(rank) to collect winnings"
