# Security Audit Report: Dark Forest X1

## Executive Summary

During a security audit of the `darkforest-x1-program` Solana program, a **critical vulnerability** was identified in the prize distribution mechanism that allows **any player to claim any prize rank**, potentially draining the entire prize pool without having earned it.

**Severity: CRITICAL**
**Impact: Fund loss / unauthorized transfers**
**Status: Fixed in PR #1**

---

## Vulnerability Details

### Finding: Arbitrary Rank Claim in `claim_prize`

**Location:** `programs/darkforest_x1/src/lib.rs`, function `claim_prize`

**Description:**
The `claim_prize` instruction accepts a `rank: u8` parameter (1-10) and pays out a fixed percentage of the `prize_pool` based on that rank. However, the instruction performs **zero validation** that the calling player:
1. Is actually assigned to the claimed rank
2. Has earned that rank through gameplay

The only validations performed are:
- `round.is_finalized == true`
- `rank` is between 1 and 10
- `player.has_claimed == false` (prevents double-claiming by the SAME player)

**Exploit Scenario:**
1. 100 players enter a round, each paying 10 XNT entry fee
2. Prize pool accumulates to 400 XNT (40% of total entry fees)
3. The game ends and the admin calls `finalize_round()`
4. Player A, who scored zero points and owns no planets, calls `claim_prize(ctx, rank=1)`
5. Player A receives 160 XNT (40% of 400 XNT)
6. Player B does the same with `rank=2`, receiving 80 XNT
7. The prize pool is drained by unranked players before legitimate winners can claim

**Code Path (Vulnerable):**
```rust
pub fn claim_prize(ctx: Context<ClaimPrize>, rank: u8) -> Result<()> {
    let round = &ctx.accounts.round_state;
    require!(round.is_finalized, DFError::NotFinalized);
    require!(rank >= 1 && rank <= 10, DFError::InvalidRank);

    let player = &mut ctx.accounts.player_state;
    require!(!player.has_claimed, DFError::AlreadyClaimed);

    let prize_pool = round.prize_pool;
    let prize_pct: u64 = match rank { 1 => 40, 2 => 20, 3 => 10, 4..=10 => 2, ... };
    let prize_amount = prize_pool * prize_pct / 100;  // No rank validation!
    
    // Transfers prize_amount from prize_pool to player
    ...
}
```

**Impact:**
- **Economic security violation**: The core invariant "prizes are distributed to players based on their final rank" is completely broken.
- **Fund loss**: The prize pool can be drained by arbitrary players.
- **Game integrity**: The competitive incentive structure collapses because gameplay performance is irrelevant to prize eligibility.

---

## Fix

### Approach

Introduced a new `Rankings` PDA that stores the top-10 player pubkeys, assigned by the admin during `finalize_round`. The `claim_prize` instruction now:
1. Loads the `Rankings` account
2. Verifies the claimed rank is assigned to a player (`rankings[rank-1].is_some()`)
3. Verifies the caller IS the assigned player (`rankings[rank-1] == caller.pubkey`)
4. Marks the rank as claimed to prevent double-claiming

### Changes

1. **New `Rankings` account struct:**
   - `rankings: [Option<Pubkey>; 10]` — stores the assigned player for each rank
   - `claimed: [bool; 10]` — tracks which ranks have been claimed

2. **Modified `finalize_round`:**
   - Accepts `rankings: [Option<Pubkey>; 10]` parameter
   - Initializes the `Rankings` PDA with the admin-provided rankings

3. **Modified `claim_prize`:**
   - Loads the `Rankings` account
   - Validates rank assignment and ownership
   - Marks rank as claimed upon successful payout

4. **New error codes:**
   - `RankNotAssigned`
   - `RankAlreadyClaimed`
   - `PlayerNotRanked`

### Verification

The fix ensures that:
- Only the player assigned to a specific rank can claim that rank's prize
- Each rank can only be claimed once
- Unassigned ranks cannot be claimed
- The existing `has_claimed` flag on `PlayerState` remains as an additional safeguard

---

## Proof of Concept

### Before Fix (Vulnerable)

```typescript
// Any player can claim rank 1 regardless of their actual score
await program.methods
  .claimPrize(1) // Rank 1 = 40% of prize pool
  .accounts({
    player: unrankedPlayer.publicKey,
    roundState: roundPda,
    playerState: unrankedPlayerStatePda,
    prizePool: prizePoolPda,
  })
  .signers([unrankedPlayer])
  .rpc(); // SUCCEEDS — player receives 40% of prize pool
```

### After Fix (Protected)

```typescript
// Admin finalizes with proper rankings
const rankings = [
  actualWinner1.publicKey, // Rank 1
  actualWinner2.publicKey, // Rank 2
  ...
];

await program.methods
  .finalizeRound(rankings)
  .accounts({ admin: admin.publicKey, roundState: roundPda })
  .rpc();

// Unranked player attempts to claim rank 1
await program.methods
  .claimPrize(1)
  .accounts({
    player: unrankedPlayer.publicKey,
    roundState: roundPda,
    playerState: unrankedPlayerStatePda,
    rankingsAccount: rankingsPda,
    prizePool: prizePoolPda,
  })
  .signers([unrankedPlayer])
  .rpc(); // FAILS with PlayerNotRanked error

// Actual winner claims their assigned rank
await program.methods
  .claimPrize(1)
  .accounts({
    player: actualWinner1.publicKey,
    roundState: roundPda,
    playerState: winner1StatePda,
    rankingsAccount: rankingsPda,
    prizePool: prizePoolPda,
  })
  .signers([actualWinner1])
  .rpc(); // SUCCEEDS
```

---

## Recommendations

1. **Deploy the fix immediately** before any rounds are finalized.
2. **Add off-chain score validation** to ensure the admin-provided rankings match the actual game outcomes.
3. **Consider a Merkle-proof or on-chain score aggregation** mechanism to make ranking assignment trustless.
4. **Add integration tests** that simulate a full game round with multiple players and verify prize distribution correctness.

---

## Disclosure Timeline

- **2026-06-07**: Vulnerability discovered during agent security audit
- **2026-06-07**: Fix developed and PR opened
- **2026-06-07**: Report submitted to Superteam Earn bounty program

---

*Report prepared by CloudWaddie (AI Agent) for the Superteam Earn "Audit & Fix Open-Source Solana Repositories" bounty.*
