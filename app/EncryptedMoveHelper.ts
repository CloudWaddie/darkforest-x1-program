// EncryptedMoveHelper — fog-of-war destination commitments and encryption.
//
// Two complementary mechanisms:
//   1. move_hash    — public commitment hashed into InFlightFleet.move_hash; verified on reveal
//   2. encryptedDst — X25519/ECDH ciphertext stored in InFlightFleet.encrypted_destination,
//                     letting an admin decrypt destinations during forced-reveal sweeps
//
// The 32-byte on-chain field stores the XOR ciphertext only. The matching ephemeral
// public key must be persisted off-chain (PermaData / oracle) so the admin can later
// recompute the shared secret and decrypt. The move_hash provides the integrity check.

import nacl from "tweetnacl";
import { createHash } from "crypto";
import { PublicKey } from "@solana/web3.js";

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

/// Compute the move_hash commitment that the program verifies on reveal:
///   sha256(to_planet_id_le || departure_time_le || owner_bytes)
export function computeMoveHash(
  toPlanetId: bigint | number,
  departureTime: bigint | number,
  owner: PublicKey
): Uint8Array {
  const h = createHash("sha256");
  h.update(u64LE(toPlanetId));
  h.update(i64LE(departureTime));
  h.update(owner.toBuffer());
  return new Uint8Array(h.digest());
}

/// Encrypt a 64-bit planet id under the round's X25519 game public key.
/// Returns exactly 32 bytes of ciphertext (XOR of plaintext with X25519 shared secret).
///
/// The plaintext layout is 8-byte planet_id (LE) || 24 random bytes.
/// `outEphemeralPublicKey` is filled in-place with the 32-byte ephemeral pubkey;
/// callers must persist this alongside the ciphertext (out-of-band) so admin can later
/// derive the same shared secret to decrypt.
export function encryptDestination(
  toPlanetId: bigint,
  gamePubkey: Uint8Array,
  outEphemeralPublicKey?: Uint8Array
): Uint8Array {
  if (gamePubkey.length !== 32) {
    throw new Error("gamePubkey must be 32 bytes (X25519 public key)");
  }

  // Ephemeral X25519 keypair
  const ephemeral = nacl.box.keyPair();

  // X25519 ECDH → 32-byte shared secret
  const shared = nacl.scalarMult(ephemeral.secretKey, gamePubkey);

  // Plaintext: 8 bytes planet_id LE + 24 random bytes (prevents known-prefix attacks)
  const plaintext = nacl.randomBytes(32);
  const view = new DataView(plaintext.buffer);
  view.setBigUint64(0, toPlanetId, true);

  // Stream-cipher XOR
  const ciphertext = new Uint8Array(32);
  for (let i = 0; i < 32; i++) ciphertext[i] = plaintext[i] ^ shared[i];

  if (outEphemeralPublicKey) {
    if (outEphemeralPublicKey.length !== 32) {
      throw new Error("outEphemeralPublicKey must be a 32-byte buffer");
    }
    outEphemeralPublicKey.set(ephemeral.publicKey);
  }

  return ciphertext;
}

/// Admin-side decryption: given the stored ciphertext, the ephemeral pubkey saved
/// off-chain at launch time, and the round's X25519 game *private* key, recover
/// the original planet_id.
export function decryptDestination(
  ciphertext: Uint8Array,
  ephemeralPublicKey: Uint8Array,
  gameSecretKey: Uint8Array
): bigint {
  if (ciphertext.length !== 32) throw new Error("ciphertext must be 32 bytes");
  if (ephemeralPublicKey.length !== 32) throw new Error("ephemeralPublicKey must be 32 bytes");
  if (gameSecretKey.length !== 32) throw new Error("gameSecretKey must be 32 bytes");

  const shared = nacl.scalarMult(gameSecretKey, ephemeralPublicKey);
  const plaintext = new Uint8Array(32);
  for (let i = 0; i < 32; i++) plaintext[i] = ciphertext[i] ^ shared[i];
  return new DataView(plaintext.buffer).getBigUint64(0, true);
}
