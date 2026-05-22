import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, SystemProgram } from "@solana/web3.js";
import fs from "fs";
import crypto from "crypto";

const RPC = "https://rpc.testnet.x1.xyz";
const PROGRAM_ID = new PublicKey("5jBDBgxBePhb9zLhZfFGHYBjaEr8VudWoRfiZ1DurKjk");
const conn = new Connection(RPC, "confirmed");

const adminKey = JSON.parse(fs.readFileSync("/root/.openclaw/workspace/memory/keys/DFRx2hxTXmJDaUb8vQbdBLX5sBimvQ4HZvb33Kx9xsWi.json"));
const admin = Keypair.fromSecretKey(Uint8Array.from(adminKey));

// Compute initialize_round discriminator
const disc = crypto.createHash("sha256").update("global:initialize_round").digest().slice(0, 8);

// Round ID = 1
const roundId = Buffer.alloc(8);
roundId.writeBigUInt64LE(1n);

// RoundState PDA
const [roundPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("round"), roundId],
  PROGRAM_ID
);

console.log("Round PDA:", roundPda.toString());
console.log("Admin:", admin.publicKey.toString());

// Build initialize_round instruction
// Args: round_id (u64)
const data = Buffer.concat([disc, roundId]);

const ix = new TransactionInstruction({
  programId: PROGRAM_ID,
  keys: [
    { pubkey: admin.publicKey, isSigner: true, isWritable: true },
    { pubkey: roundPda, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ],
  data,
});

const tx = new Transaction().add(ix);
const { blockhash } = await conn.getLatestBlockhash();
tx.recentBlockhash = blockhash;
tx.feePayer = admin.publicKey;

const sig = await conn.sendTransaction(tx, [admin]);
await conn.confirmTransaction(sig, "confirmed");
console.log("Round 1 initialized! Tx:", sig);
