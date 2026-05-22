// X1ContractsAPI — client-side constants and helpers for the Dark Forest X1 Anchor program.

import { PublicKey } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey(
  "5jBDBgxBePhb9zLhZfFGHYBjaEr8VudWoRfiZ1DurKjk"
);

export const TREASURY = new PublicKey(
  "TiPy76viRMRTcKsZMfNp9enh2cCfaUXg3LPdjtpmBDu"
);

export const PERMADATA_PROGRAM = new PublicKey(
  "ECgaMEwH4KLSz3awDo1vz84mSrx5n6h1ZCrbmunB5UxB"
);

// ─── PDA helpers ────────────────────────────────────────────────────────────

const enc = new TextEncoder();
const u64LE = (n: bigint | number): Uint8Array => {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigUint64(0, BigInt(n), true);
  return buf;
};
const i64LE = (n: bigint | number): Uint8Array => {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigInt64(0, BigInt(n), true);
  return buf;
};

export const roundPDA = (roundId: bigint | number): [PublicKey, number] =>
  PublicKey.findProgramAddressSync(
    [enc.encode("round"), u64LE(roundId)],
    PROGRAM_ID
  );

export const playerPDA = (
  roundId: bigint | number,
  player: PublicKey
): [PublicKey, number] =>
  PublicKey.findProgramAddressSync(
    [enc.encode("player"), u64LE(roundId), player.toBuffer()],
    PROGRAM_ID
  );

export const planetPDA = (
  roundId: bigint | number,
  planetId: bigint | number
): [PublicKey, number] =>
  PublicKey.findProgramAddressSync(
    [enc.encode("planet"), u64LE(roundId), u64LE(planetId)],
    PROGRAM_ID
  );

export const fleetPDA = (
  roundId: bigint | number,
  owner: PublicKey,
  departureTime: bigint | number
): [PublicKey, number] =>
  PublicKey.findProgramAddressSync(
    [enc.encode("fleet"), u64LE(roundId), owner.toBuffer(), i64LE(departureTime)],
    PROGRAM_ID
  );

export const prizePoolPDA = (roundId: bigint | number): [PublicKey, number] =>
  PublicKey.findProgramAddressSync(
    [enc.encode("prize_pool"), u64LE(roundId)],
    PROGRAM_ID
  );
