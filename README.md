# Dark Forest X1

**A port of the Dark Forest space conquest game to the X1 blockchain.**

Dark Forest X1 is a competitive on-chain strategy game where players explore a vast universe, capture planets, launch fleets, and fight for control — all recorded immutably on X1.

---

## Game Rules

### Overview
- Each **round** lasts **30 days**
- Players enter by paying a **10 XNT entry fee**
- The universe is a 1,000,000 × 1,000,000 coordinate space
- Players discover planets, send fleets, and capture enemy territory
- The top-ranked players by score share the prize pool at the end

### Scoring
- **Score = planets owned × level + captures**
- Capturing a higher-level planet gives more points

### Entry Window
- **Entry is only open during the first 7 days of a round.** After Day 7 the gate closes — wait for Round 2.
- Attempting to join after the entry deadline will be rejected on-chain with `EntryWindowClosed`.

### Winning
- **Rank 1:** 40% of prize pool
- **Rank 2:** 20%
- **Rank 3:** 10%
- **Ranks 4–10:** 2% each
- **Remaining** (11–top 10% of players): split of leftover pool

---

## Fee Structure

### Entry Fee
| Component | Amount | Destination |
|-----------|--------|-------------|
| House fee | 6 XNT (60%) | Treasury wallet |
| Prize pool | 4 XNT (40%) | Prize pool PDA |

### Move Fees (Exponential Anti-Bot Design)
| Moves This Round | Fee Per Move |
|-----------------|--------------|
| 1–100           | 0.05 XNT     |
| 101–200         | 0.10 XNT     |
| 201–300         | 0.20 XNT     |
| 301–400         | 0.40 XNT     |
| 401–500         | 0.80 XNT     |
| 501+            | 1.60 XNT     |

Move fees apply to: `initialize_planet`, `launch_fleet`, `upgrade_planet`.

---

## Stealth Mode Schedule

Each 30-day round alternates between **LIGHT** and **DARK** periods. During dark periods, the battlefield goes silent — destinations are hidden, fees rise, and anything unrevealed at the Final Reveal is destroyed.

| Period | Days | Duration | Mode |
|--------|------|----------|------|
| Opening | 0–3 | 3 days | 🟡 LIGHT |
| Dark #1 | 3–5 | 48 hrs | 🔴 DARK |
| Light #2 | 5–8 | 3 days | 🟡 LIGHT |
| Dark #2 | 8–10 | 48 hrs | 🔴 DARK |
| Light #3 | 10–13 | 3 days | 🟡 LIGHT |
| Dark #3 | 13–15 | 48 hrs | 🔴 DARK |
| Light #4 | 15–18 | 3 days | 🟡 LIGHT |
| Dark #4 | 18–20 | 48 hrs | 🔴 DARK |
| Final Push | 20–27 | 7 days | 🟡 LIGHT |
| **Final Dark** | **27–29** | **48 hrs** | **🔴 DARK** |
| **REVEAL** | **Day 29+** | — | **💥 END** |

### What Changes During Dark Periods

| Feature | LIGHT | DARK |
|---------|-------|------|
| Move fees | Base tier | **1.5× base** (STEALTH_MOVE_MULTIPLIER = 15/10) |
| Fleet destinations | Visible OR hashed (player choice) | **Hash REQUIRED** (non-zero move_hash enforced) |
| Planet changes | Visible | Hidden (no public signals) |
| Stealth flag | `stealth_mode_active = false` | `stealth_mode_active = true` |

### Syncing the On-Chain Stealth Flag

The stealth flag is **not automatic** — anyone can call `toggle_stealth_mode()` to sync it with the current block time. Clients should call this at period transitions.

### The Final Reveal

After **Day 29** (elapsed ≥ 29 × 86,400 seconds from round start):
1. Anyone calls `trigger_final_reveal()` — this ends the game
2. `round_state.final_stealth_triggered = true`, `is_active = false`
3. **All unrevealed in-flight fleets are auto-destroyed** — the owner loses those troops with no combat (handled on any subsequent resolve/reveal call)
4. Admin calls `finalize_round()` to lock scores and open prize claims
5. Players call `claim_prize(rank)` to collect winnings

> ⚠️ `finalize_round()` requires `final_stealth_triggered == true`. The game cannot be ended early.

---

## Instructions

### `initialize_round(round_id)`
*Admin only.* Creates a new 30-day round. Sets start/end time, activates the round.

### `enter_round(home_x, home_y)`
Player pays 10 XNT entry fee. Receives a home planet at coordinates `(home_x, home_y)`.
- Home planets start with 5× the base population cap
- Coordinates must be within `[0, 1_000_000)`

### `initialize_planet(planet_x, planet_y)`
Discover and claim an unowned planet. Costs a move fee (exponential tier based on your moves this round).

### `launch_fleet(from_planet_id, population_pct, move_hash, arrival_time)`
Send `population_pct%` of a planet's population toward a **hidden** destination.
- **Fog of war:** `to_planet_id` is NOT stored on-chain — only a hash commitment
- `move_hash = SHA256(to_planet_id.le_bytes || departure_time.le_bytes || owner.bytes)`
- Client provides `arrival_time` (calculated from known distance)
- Validates: `arrival_time > now` and `arrival_time ≤ now + 7 days`
- **Lock period:** Disabled in the last 10 minutes of a round
- Creates an `InFlightFleet` PDA with hidden destination

### `reveal_move(fleet_id, to_planet_id, permadata_store_key)`
Reveal the fleet's destination and resolve combat. Can only be called after `arrival_time`.
- On-chain verification: `SHA256(to_planet_id || departure_time || owner) == fleet.move_hash`
- `permadata_store_key` identifies the PermaData account holding the encrypted move record
- **Friendly (same owner):** Population is added to the destination
- **Attack:** Combat math:
  - `effective_defense = defender_pop × defense_factor / 100`
  - If `attacker_pop > effective_defense` → attacker wins, takes planet
  - Otherwise → defender holds

### `resolve_arrival(fleet_id, to_planet_id)`
Legacy arrival resolution (no hash verification). Prefer `reveal_move` for new fleets.

### `upgrade_planet(planet_id, upgrade_type)`
Spend silver to upgrade a planet you own. Costs a move fee.
- `upgrade_type = 0` → Population cap +500
- `upgrade_type = 1` → Defense +20
- `upgrade_type = 2` → Speed tier upgrade

### `toggle_stealth_mode()`
Permissionless. Anyone can call this to sync `round_state.stealth_mode_active` with the current block time. Evaluates `is_stealth_mode(round_start, now)` and updates the flag. Emits `StealthModeChanged` event.

### `trigger_final_reveal()`
Permissionless. Can only be called after Day 29 (elapsed ≥ 29 × 86,400s). Sets `final_stealth_triggered = true` and `is_active = false`. All subsequent `reveal_move` / `resolve_arrival` calls for unrevealed fleets will auto-destroy those fleets. Emits `FinalReveal` event.

### `finalize_round()`
*Admin only.* Requires `final_stealth_triggered == true`. Locks the round, enables prize claims.

### `claim_prize(rank)`
*After round is finalized.* Player claims their prize for finishing in the given rank.
- Can only claim once (`has_claimed` flag)

---

## Move Privacy via PermaData

Dark Forest X1 implements **client-side fog of war** using [PermaData](https://ECgaMEwH4KLSz3awDo1vz84mSrx5n6h1ZCrbmunB5UxB) on X1 — no ZK proofs required.

### How It Works

```
1. Player decides to launch: planet A → planet B
2. Client constructs move data: { from, to, population_pct, timestamp }
3. Client encrypts the blob with their wallet key (~64–128 bytes)
4. Client writes encrypted blob to PermaData → receives permadata_store_key
5. Client computes: move_hash = SHA256(to_planet_id || departure_time || owner)
6. Player submits launch_fleet(from, population_pct, move_hash, arrival_time)
7. On-chain: contract stores move_hash — destination is HIDDEN
8. At arrival: player calls reveal_move(fleet_id, to_planet_id, permadata_store_key)
9. On-chain: contract verifies hash, executes combat, closes fleet account
```

### Why PermaData Instead of ZK?

| | ZK Proofs | PermaData (this approach) |
|---|---|---|
| **Complexity** | Very high | Low |
| **On-chain cost** | High (verifier accounts) | Minimal (32-byte hash) |
| **Client work** | Proof generation (seconds) | Encrypt + SHA256 (instant) |
| **Privacy guarantee** | Cryptographic | Cryptographic + permadataauditable |
| **MVP speed** | Months | Days |

For a game MVP, PermaData gives us the same fog-of-war guarantee at a fraction of the complexity. The encrypted move record is stored permanently on X1, giving both privacy AND auditability — players can always prove their moves were legitimate.

### Revenue

Every fleet launch stores one PermaData record (~0.001 XNT per store). As the game grows, this generates passive revenue proportional to game activity.

### PermaData Program
```
ECgaMEwH4KLSz3awDo1vz84mSrx5n6h1ZCrbmunB5UxB
```

---

## Account Structures

| Account | Description |
|---------|-------------|
| `RoundState` | Round metadata, prize pool, timing |
| `PlayerState` | Per-player stats: score, moves, silver |
| `PlanetState` | Planet ownership, population, defense, coordinates |
| `InFlightFleet` | In-transit fleet tracking departure/arrival |

All accounts are PDAs with deterministic seeds.

---

## Security

- **Admin-only:** `initialize_round`, `finalize_round`
- **Lock period:** No fleets in last 10 min of round
- **One claim:** `has_claimed` prevents double-dipping
- **Bounds check:** Coordinates validated against `UNIVERSE_SIZE`
- **Exponential fees:** Bot protection via escalating move costs

---

## How to Run a Round

```bash
# 1. Deploy
bash scripts/deploy.sh https://rpc.mainnet.x1.xyz ~/.config/solana/id.json

# 2. Initialize round #1
# (use your client SDK or anchor test script)
# anchor run initialize -- --round-id 1

# 3. Players enter for 10 XNT and claim home planets

# 4. Game runs for 30 days...

# 5. After end_time, admin finalizes
# anchor run finalize

# 6. Players claim prizes
# anchor run claim -- --rank 1
```

---

## Constants

```rust
ENTRY_FEE_LAMPORTS        = 10_000_000_000  // 10 XNT
HOUSE_PCT                 = 60
PRIZE_PCT                 = 40
TREASURY                  = "TiPy76viRMRTcKsZMfNp9enh2cCfaUXg3LPdjtpmBDu"
MOVE_FEE_BASE             = 50_000_000      // 0.05 XNT
ROUND_DURATION            = 30 days
LOCK_PERIOD               = 10 minutes
MAX_PLANETS_PER_PLAYER    = 50
UNIVERSE_SIZE             = 1_000_000

// Stealth Mode
STEALTH_DURATION_SECONDS  = 172_800        // 48 hours
STEALTH_MOVE_MULTIPLIER   = 15             // 1.5× fee during dark (×10 basis)
```

---

## Network

- **Chain:** X1 (SVM-compatible, ~400ms block time)
- **Token:** XNT (9 decimals)
- **RPC:** https://rpc.mainnet.x1.xyz
- **Explorer:** https://explorer.x1.xyz

---

*Built with Anchor 0.30.1 | x1scroll.io*
