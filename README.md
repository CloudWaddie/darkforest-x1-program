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

## Instructions

### `initialize_round(round_id)`
*Admin only.* Creates a new 30-day round. Sets start/end time, activates the round.

### `enter_round(home_x, home_y)`
Player pays 10 XNT entry fee. Receives a home planet at coordinates `(home_x, home_y)`.
- Home planets start with 5× the base population cap
- Coordinates must be within `[0, 1_000_000)`

### `initialize_planet(planet_x, planet_y)`
Discover and claim an unowned planet. Costs a move fee (exponential tier based on your moves this round).

### `launch_fleet(from_planet_id, to_planet_id, population_pct)`
Send `population_pct%` of a planet's population toward a target planet.
- **Lock period:** Disabled in the last 10 minutes of a round
- Travel time = `floor(distance / BASE_SPEED) + 1` seconds
- Creates an `InFlightFleet` PDA that anyone can resolve after arrival

### `resolve_arrival(fleet_id)`
Anyone can call this after `arrival_time`.
- **Friendly (same owner):** Population is added to the destination
- **Attack:** Combat math:
  - `effective_defense = defender_pop × defense_factor / 100`
  - If `attacker_pop > effective_defense` → attacker wins, takes planet
  - Otherwise → defender holds

### `upgrade_planet(planet_id, upgrade_type)`
Spend silver to upgrade a planet you own. Costs a move fee.
- `upgrade_type = 0` → Population cap +500
- `upgrade_type = 1` → Defense +20
- `upgrade_type = 2` → Speed tier upgrade

### `finalize_round()`
*Admin only.* Call after `end_time`. Locks the round, enables prize claims.

### `claim_prize(rank)`
*After round is finalized.* Player claims their prize for finishing in the given rank.
- Can only claim once (`has_claimed` flag)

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
ENTRY_FEE_LAMPORTS    = 10_000_000_000  // 10 XNT
HOUSE_PCT             = 60
PRIZE_PCT             = 40
TREASURY              = "TiPy76viRMRTcKsZMfNp9enh2cCfaUXg3LPdjtpmBDu"
MOVE_FEE_BASE         = 50_000_000      // 0.05 XNT
ROUND_DURATION        = 30 days
LOCK_PERIOD           = 10 minutes
MAX_PLANETS_PER_PLAYER = 50
UNIVERSE_SIZE         = 1_000_000
```

---

## Network

- **Chain:** X1 (SVM-compatible, ~400ms block time)
- **Token:** XNT (9 decimals)
- **RPC:** https://rpc.mainnet.x1.xyz
- **Explorer:** https://explorer.x1.xyz

---

*Built with Anchor 0.30.1 | x1scroll.io*
