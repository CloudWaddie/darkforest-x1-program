import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { DarkforestX1 } from "../target/types/darkforest_x1";
import { expect } from "chai";

describe("darkforest_x1 - claim_prize security fix", () => {
  anchor.setProvider(anchor.AnchorProvider.env());
  const program = anchor.workspace.DarkforestX1 as Program<DarkforestX1>;
  const provider = anchor.getProvider() as anchor.AnchorProvider;

  let admin: anchor.web3.Keypair;
  let player1: anchor.web3.Keypair;
  let player2: anchor.web3.Keypair;
  let roundPda: anchor.web3.PublicKey;
  let rankingsPda: anchor.web3.PublicKey;
  let prizePoolPda: anchor.web3.PublicKey;

  beforeEach(async () => {
    admin = anchor.web3.Keypair.generate();
    player1 = anchor.web3.Keypair.generate();
    player2 = anchor.web3.Keypair.generate();

    await provider.connection.requestAirdrop(admin.publicKey, 10 * anchor.web3.LAMPORTS_PER_SOL);
    await provider.connection.requestAirdrop(player1.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);
    await provider.connection.requestAirdrop(player2.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);

    const roundId = new anchor.BN(1);
    [roundPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("round"), roundId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    [rankingsPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("rankings"), roundId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    [prizePoolPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("prize_pool"), roundId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );
  });

  it("should prevent an unranked player from claiming rank 1", async () => {
    await program.methods
      .initializeRound(new anchor.BN(1), Buffer.alloc(32))
      .accounts({
        admin: admin.publicKey,
        roundState: roundPda,
      })
      .signers([admin])
      .rpc();

    const [player1State] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("player"), new anchor.BN(1).toArrayLike(Buffer, "le", 8), player1.publicKey.toBuffer()],
      program.programId
    );

    await program.methods
      .enterRound(new anchor.BN(100), new anchor.BN(100))
      .accounts({
        player: player1.publicKey,
        roundState: roundPda,
        playerState: player1State,
        homePlanet: anchor.web3.PublicKey.findProgramAddressSync(
          [Buffer.from("planet"), new anchor.BN(1).toArrayLike(Buffer, "le", 8), ...],
          program.programId
        )[0],
        treasury: new anchor.web3.PublicKey("TiPy76viRMRTcKsZMfNp9enh2cCfaUXg3LPdjtpmBDu"),
        prizePool: prizePoolPda,
      })
      .signers([player1])
      .rpc();

    await program.methods
      .triggerFinalReveal()
      .accounts({
        caller: admin.publicKey,
        roundState: roundPda,
      })
      .rpc();

    const rankings = Array(10).fill(null);
    rankings[1] = player1.publicKey;

    await program.methods
      .finalizeRound(rankings)
      .accounts({
        admin: admin.publicKey,
        roundState: roundPda,
        rankingsAccount: rankingsPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([admin])
      .rpc();

    try {
      await program.methods
        .claimPrize(1)
        .accounts({
          player: player1.publicKey,
          roundState: roundPda,
          playerState: player1State,
          rankingsAccount: rankingsPda,
          prizePool: prizePoolPda,
        })
        .signers([player1])
        .rpc();
      expect.fail("Should have thrown PlayerNotRanked error");
    } catch (err) {
      expect(err.toString()).to.include("PlayerNotRanked");
    }

    await program.methods
      .claimPrize(2)
      .accounts({
        player: player1.publicKey,
        roundState: roundPda,
        playerState: player1State,
        rankingsAccount: rankingsPda,
        prizePool: prizePoolPda,
      })
      .signers([player1])
      .rpc();

    try {
      await program.methods
        .claimPrize(2)
        .accounts({
          player: player1.publicKey,
          roundState: roundPda,
          playerState: player1State,
          rankingsAccount: rankingsPda,
          prizePool: prizePoolPda,
        })
        .signers([player1])
        .rpc();
      expect.fail("Should have thrown RankAlreadyClaimed error");
    } catch (err) {
      expect(err.toString()).to.include("RankAlreadyClaimed");
    }
  });

  it("should prevent claiming an unassigned rank", async () => {
    await program.methods
      .initializeRound(new anchor.BN(1), Buffer.alloc(32))
      .accounts({ admin: admin.publicKey, roundState: roundPda })
      .signers([admin])
      .rpc();

    const [player2State] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("player"), new anchor.BN(1).toArrayLike(Buffer, "le", 8), player2.publicKey.toBuffer()],
      program.programId
    );

    await program.methods
      .enterRound(new anchor.BN(200), new anchor.BN(200))
      .accounts({
        player: player2.publicKey,
        roundState: roundPda,
        playerState: player2State,
        homePlanet: anchor.web3.PublicKey.findProgramAddressSync(
          [Buffer.from("planet"), new anchor.BN(1).toArrayLike(Buffer, "le", 8), ...],
          program.programId
        )[0],
        treasury: new anchor.web3.PublicKey("TiPy76viRMRTcKsZMfNp9enh2cCfaUXg3LPdjtpmBDu"),
        prizePool: prizePoolPda,
      })
      .signers([player2])
      .rpc();

    await program.methods
      .triggerFinalReveal()
      .accounts({ caller: admin.publicKey, roundState: roundPda })
      .rpc();

    const rankings = Array(10).fill(null);
    rankings[0] = player2.publicKey;

    await program.methods
      .finalizeRound(rankings)
      .accounts({
        admin: admin.publicKey,
        roundState: roundPda,
        rankingsAccount: rankingsPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([admin])
      .rpc();

    try {
      await program.methods
        .claimPrize(5)
        .accounts({
          player: player2.publicKey,
          roundState: roundPda,
          playerState: player2State,
          rankingsAccount: rankingsPda,
          prizePool: prizePoolPda,
        })
        .signers([player2])
        .rpc();
      expect.fail("Should have thrown RankNotAssigned error");
    } catch (err) {
      expect(err.toString()).to.include("RankNotAssigned");
    }
  });
});
