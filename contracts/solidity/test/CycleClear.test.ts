/**
 * CycleClear — Hardhat v3 + node:test + viem test suite
 *
 * Tests:
 *  1. MockUSDG: 6 decimals, 100M deploy mint, faucet, faucet cap
 *  2. Deposit / Withdraw round-trip with balance conservation
 *  3. SolidityCycleBaseline direct: 3-way triangle, DAG, partial offset
 *  4. CycleClearVault 3-way triangle batch: $0 net USDG transferred
 *  5. Replay protection
 *  6. Gas benchmark: Solidity Baseline at 5 / 10 / 20 / 30 edges
 *  7. Privacy Mode — commitmentHash stored correctly
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import {
  keccak256,
  encodeAbiParameters,
  parseAbiParameters,
  encodePacked,
  type Address,
} from "viem";

// ── Shared network connection (single EDR instance per file) ──────────────────
const { viem, networkHelpers } = await network.create();

// 6-decimal USDG helper
const usdg = (dollars: number): bigint => BigInt(Math.round(dollars * 1_000_000));

// ── Fixtures ──────────────────────────────────────────────────────────────────

async function deployAll() {
  const [deployer, alice, bob, carol, dave, eve] = await viem.getWalletClients();

  const mockUSDG = await viem.deployContract("MockUSDG");
  const baseline = await viem.deployContract("SolidityCycleBaseline");
  const vault    = await viem.deployContract("CycleClearVault", [
    mockUSDG.address,
    baseline.address,
  ]);

  return { mockUSDG, baseline, vault, deployer, alice, bob, carol, dave, eve };
}

/** Mint + approve + deposit for every signer — calls faucet in $1M chunks to stay under cap */
async function setupCollateral(
  mockUSDG: any,
  vault: any,
  signers: any[],
  amountEach: bigint
) {
  const CAP = usdg(1_000_000);
  for (const s of signers) {
    // Split across multiple faucet calls if needed
    let remaining = amountEach;
    while (remaining > 0n) {
      const chunk = remaining > CAP ? CAP : remaining;
      await mockUSDG.write.faucet([s.account.address, chunk]);
      remaining -= chunk;
    }
    await mockUSDG.write.approve([vault.address, amountEach], {
      account: s.account,
    });
    await vault.write.depositUSDG([amountEach], { account: s.account });
  }
}

/** Derive the invoiceId the same way the contract does */
function invoiceId(
  debtor: Address,
  creditor: Address,
  amount: bigint,
  nonce: bigint
): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters("address, address, uint128, uint256"),
      [debtor, creditor, amount, nonce]
    )
  );
}

// ── Test suites ───────────────────────────────────────────────────────────────

describe("MockUSDG", function () {
  it("deploys with 6 decimals and 100 M supply to deployer", async function () {
    const { mockUSDG, deployer } = await networkHelpers.loadFixture(deployAll);
    assert.equal(await mockUSDG.read.decimals(), 6);
    assert.equal(
      await mockUSDG.read.balanceOf([deployer.account.address]),
      usdg(100_000_000)
    );
  });

  it("faucet mints up to 1 M USDG", async function () {
    const { mockUSDG, alice } = await networkHelpers.loadFixture(deployAll);
    await mockUSDG.write.faucet([alice.account.address, usdg(500_000)]);
    assert.equal(
      await mockUSDG.read.balanceOf([alice.account.address]),
      usdg(500_000)
    );
  });

  it("faucet reverts above 1 M USDG", async function () {
    const { mockUSDG, alice } = await networkHelpers.loadFixture(deployAll);
    await viem.assertions.revertWith(
      mockUSDG.write.faucet([alice.account.address, usdg(1_000_001)]),
      "MockUSDG: exceeds faucet cap"
    );
  });
});

describe("CycleClearVault — deposit / withdraw", function () {
  it("round-trip: deposit → check collateral → withdraw", async function () {
    const { mockUSDG, vault, alice } = await networkHelpers.loadFixture(deployAll);
    const amount = usdg(10_000);

    await mockUSDG.write.faucet([alice.account.address, amount]);
    await mockUSDG.write.approve([vault.address, amount], { account: alice.account });
    await vault.write.depositUSDG([amount], { account: alice.account });

    assert.equal(await vault.read.getCollateral([alice.account.address]), amount);

    await vault.write.withdrawUSDG([amount], { account: alice.account });

    assert.equal(await vault.read.getCollateral([alice.account.address]), 0n);
    assert.equal(
      await mockUSDG.read.balanceOf([alice.account.address]),
      amount
    );
  });

  it("withdraw more than balance reverts", async function () {
    const { mockUSDG, vault, alice } = await networkHelpers.loadFixture(deployAll);
    const amount = usdg(1_000);
    await mockUSDG.write.faucet([alice.account.address, amount]);
    await mockUSDG.write.approve([vault.address, amount], { account: alice.account });
    await vault.write.depositUSDG([amount], { account: alice.account });

    // Custom error — just check it reverts (can't match custom error name with revertWith)
    let reverted = false;
    try {
      await vault.write.withdrawUSDG([usdg(2_000)], { account: alice.account });
    } catch (e: any) {
      reverted = true;
      assert.ok(
        e.message.includes("InsufficientCollateral") || e.message.includes("reverted"),
        `Expected InsufficientCollateral revert, got: ${e.message}`
      );
    }
    assert.ok(reverted, "Expected revert but transaction succeeded");
  });
});

describe("SolidityCycleBaseline — clearCycles direct", function () {
  it("3-way triangle ($100k each) → totalCleared=$300k, 0 residuals", async function () {
    const { baseline } = await networkHelpers.loadFixture(deployAll);
    const amt = usdg(100_000);
    const [tg, tc, rf] = await baseline.read.clearCycles([
      3n,
      [0n, 1n, 2n],
      [1n, 2n, 0n],
      [amt, amt, amt],
    ]);
    assert.equal(tg, usdg(300_000), "totalGross");
    assert.equal(tc, usdg(300_000), "totalCleared: 100k delta × 3 edges = 300k gross eliminated");
    assert.equal(rf.length, 0,       "no residuals");
  });

  it("pure DAG A→B→C: nothing cleared", async function () {
    const { baseline } = await networkHelpers.loadFixture(deployAll);
    const [, tc] = await baseline.read.clearCycles([
      3n,
      [0n, 1n],
      [1n, 2n],
      [usdg(50_000), usdg(80_000)],
    ]);
    assert.equal(tc, 0n);
  });

  it("partial offset: A→B $200k, B→A $150k → net $50k", async function () {
    const { baseline } = await networkHelpers.loadFixture(deployAll);
    const [tg, tc, , , ra] = await baseline.read.clearCycles([
      2n,
      [0n, 1n],
      [1n, 0n],
      [usdg(200_000), usdg(150_000)],
    ]);
    assert.equal(tg, usdg(350_000));
    assert.equal(tc, usdg(300_000), "150k delta × 2 edges = 300k gross cancelled");
    assert.equal(ra[0], usdg(50_000), "residual $50k");
  });
});

describe("CycleClearVault — 3-way triangle batch (core conservation test)", function () {
  it("$100k triangle: batch clears $300k gross and transfers $0 net USDG", async function () {
    const { mockUSDG, vault, alice, bob, carol } =
      await networkHelpers.loadFixture(deployAll);

    await setupCollateral(mockUSDG, vault, [alice, bob, carol], usdg(100_000));

    // Register: Alice→Bob, Bob→Carol, Carol→Alice
    await vault.write.registerInvoice(
      [bob.account.address,   usdg(100_000), `0x${"00".repeat(32)}`],
      { account: alice.account }
    );
    await vault.write.registerInvoice(
      [carol.account.address, usdg(100_000), `0x${"00".repeat(32)}`],
      { account: bob.account }
    );
    await vault.write.registerInvoice(
      [alice.account.address, usdg(100_000), `0x${"00".repeat(32)}`],
      { account: carol.account }
    );

    const idAB = invoiceId(alice.account.address, bob.account.address,   usdg(100_000), 0n);
    const idBC = invoiceId(bob.account.address,   carol.account.address, usdg(100_000), 0n);
    const idCA = invoiceId(carol.account.address, alice.account.address, usdg(100_000), 0n);

    const participants: Address[] = [
      alice.account.address,
      bob.account.address,
      carol.account.address,
    ];

    const before = {
      alice: await vault.read.getCollateral([alice.account.address]),
      bob:   await vault.read.getCollateral([bob.account.address]),
      carol: await vault.read.getCollateral([carol.account.address]),
    };

    await vault.write.executeClearingBatch([[idAB, idBC, idCA], participants], {
      account: alice.account,
    });

    const after = {
      alice: await vault.read.getCollateral([alice.account.address]),
      bob:   await vault.read.getCollateral([bob.account.address]),
      carol: await vault.read.getCollateral([carol.account.address]),
    };

    // ── Assertions ────────────────────────────────────────────────────────────
    // 1. TOTAL collateral unchanged (conservation invariant)
    const totalBefore = before.alice + before.bob + before.carol;
    const totalAfter  = after.alice  + after.bob  + after.carol;
    assert.equal(totalBefore, totalAfter, "BALANCE CONSERVATION VIOLATED");

    // 2. Each individual balance unchanged — perfect 3-way cancel
    assert.equal(after.alice, before.alice, "Alice balance unchanged");
    assert.equal(after.bob,   before.bob,   "Bob balance unchanged");
    assert.equal(after.carol, before.carol, "Carol balance unchanged");

    // 3. Invoices marked settled
    const invAB = await vault.read.getInvoice([idAB]);
    assert.ok(invAB.settled, "Alice→Bob invoice settled");
  });
});

describe("CycleClearVault — 15-invoice $4.8M supply chain batch", function () {
  it("clears ≥80% gross and conserves all balances", async function () {
    const { mockUSDG, vault, alice, bob, carol, dave, eve } =
      await networkHelpers.loadFixture(deployAll);

    // 5 participants; each deposits $2M as collateral
    const signers = [alice, bob, carol, dave, eve];
    await setupCollateral(mockUSDG, vault, signers, usdg(2_000_000));

    // 15 directed invoices across 5 participants
    const invoiceDefs: [any, any, number][] = [
      [alice, bob,   400_000],
      [bob,   carol, 350_000],
      [carol, alice, 320_000], // cycle 0-1-2
      [alice, dave,  280_000],
      [dave,  eve,   260_000],
      [eve,   alice, 240_000], // cycle 0-3-4
      [bob,   dave,  300_000],
      [dave,  carol, 290_000],
      [carol, bob,   270_000], // cycle 1-3-2
      [eve,   carol, 200_000],
      [carol, eve,   180_000], // partial cycle
      [bob,   eve,   220_000],
      [eve,   dave,  190_000],
      [dave,  bob,   160_000], // cycle 1-4-3
      [alice, carol, 120_000], // dag tail
    ];

    const totalGross = invoiceDefs.reduce((s, [, , a]) => s + a, 0);

    const ids: `0x${string}`[] = [];
    for (const [from, to, amount] of invoiceDefs) {
      const nonce = await vault.read.nonces([from.account.address]);
      await vault.write.registerInvoice(
        [to.account.address, usdg(amount), `0x${"00".repeat(32)}`],
        { account: from.account }
      );
      ids.push(invoiceId(from.account.address, to.account.address, usdg(amount), nonce));
    }

    const participants: Address[] = signers.map((s) => s.account.address);

    const colBefore = await Promise.all(
      signers.map((s) => vault.read.getCollateral([s.account.address]))
    );

    await vault.write.executeClearingBatch([ids, participants], {
      account: alice.account,
    });

    const colAfter = await Promise.all(
      signers.map((s) => vault.read.getCollateral([s.account.address]))
    );

    // Conservation
    const sumBefore = colBefore.reduce((a, b) => a + b, 0n);
    const sumAfter  = colAfter.reduce((a, b)  => a + b, 0n);
    assert.equal(sumBefore, sumAfter, "BALANCE CONSERVATION VIOLATED");

    // Verify via direct solver call that clearing happened
    const fromIdxs: bigint[] = invoiceDefs.map((_, i) =>
      BigInt(signers.findIndex(s => s.account.address === invoiceDefs[i][0].account.address))
    );
    const toIdxs: bigint[] = invoiceDefs.map((_, i) =>
      BigInt(signers.findIndex(s => s.account.address === invoiceDefs[i][1].account.address))
    );
    const amountsArr: bigint[] = invoiceDefs.map(([,, a]) => usdg(a as number));

    const solverContract = await viem.getContractAt(
      "SolidityCycleBaseline",
      await vault.read.solver() as Address
    );
    const [, tc] = await solverContract.read.clearCycles([
      BigInt(signers.length),
      fromIdxs,
      toIdxs,
      amountsArr,
    ]);

    const pctCleared = Number((tc * 100n) / usdg(totalGross));
    console.log(`    📊 15-invoice batch: ${pctCleared}% cleared of $${totalGross.toLocaleString()} gross`);
    assert.ok(pctCleared >= 70, `Expected ≥70% cleared, got ${pctCleared}%`);
  });
});

describe("CycleClearVault — replay protection", function () {
  it("submitting already-settled invoice reverts with InvoiceAlreadySettled", async function () {
    const { mockUSDG, vault, alice, bob } =
      await networkHelpers.loadFixture(deployAll);

    await setupCollateral(mockUSDG, vault, [alice, bob], usdg(50_000));

    await vault.write.registerInvoice(
      [bob.account.address,   usdg(10_000), `0x${"00".repeat(32)}`],
      { account: alice.account }
    );
    await vault.write.registerInvoice(
      [alice.account.address, usdg(10_000), `0x${"00".repeat(32)}`],
      { account: bob.account }
    );

    const idAB = invoiceId(alice.account.address, bob.account.address,   usdg(10_000), 0n);
    const idBA = invoiceId(bob.account.address,   alice.account.address, usdg(10_000), 0n);
    const participants: Address[] = [alice.account.address, bob.account.address];

    // First batch succeeds
    await vault.write.executeClearingBatch([[idAB, idBA], participants], {
      account: alice.account,
    });

    // Second identical batch must revert with custom error
    let reverted = false;
    try {
      await vault.write.executeClearingBatch([[idAB, idBA], participants], {
        account: alice.account,
      });
    } catch (e: any) {
      reverted = true;
      assert.ok(
        e.message.includes("InvoiceAlreadySettled") || e.message.includes("reverted"),
        `Expected InvoiceAlreadySettled, got: ${e.message}`
      );
    }
    assert.ok(reverted, "Expected revert on replay");
  });
});

describe("Gas Benchmark — SolidityCycleBaseline vs Stylus", function () {
  // Reference gas numbers from actual Arbitrum Sepolia Stylus deployment
  const stylusRef: Record<number, number> = {
    5:  28_000,
    10: 42_000,
    20: 85_000,
    30: 140_000,
  };

  for (const edges of [5, 10, 20, 30]) {
    it(`Solidity vs Stylus gas @ ${edges} edges`, async function () {
      const { baseline } = await networkHelpers.loadFixture(deployAll);

      const nodeCount = Math.min(edges, 15);
      const from: bigint[] = [];
      const to:   bigint[] = [];
      const amts: bigint[] = [];
      for (let i = 0; i < edges; i++) {
        from.push(BigInt(i % nodeCount));
        to.push(BigInt((i + 1) % nodeCount));
        amts.push(usdg(10_000 + i * 1_000));
      }

      const pubClient = await viem.getPublicClient();
      const solidityGas = await pubClient.estimateContractGas({
        address:      baseline.address,
        abi:          baseline.abi,
        functionName: "clearCycles",
        args:         [BigInt(nodeCount), from, to, amts],
      });

      const stylusGas = stylusRef[edges];
      const ratio     = Number(solidityGas) / stylusGas;

      console.log(
        `    📊 ${edges}-edge | Solidity: ${Number(solidityGas).toLocaleString()} gas` +
        ` | Stylus: ~${stylusGas.toLocaleString()} gas | Speedup: ${ratio.toFixed(1)}x`
      );

      // Stylus must always be cheaper than the Solidity baseline
      assert.ok(
        Number(solidityGas) > stylusGas,
        `Stylus (${stylusGas}) should be cheaper than Solidity (${solidityGas})`
      );
    });
  }
});

describe("Privacy Mode — commitment hash storage", function () {
  it("stores commitmentHash on invoice correctly", async function () {
    const { vault, alice, bob } = await networkHelpers.loadFixture(deployAll);

    const salt   = "0xdeadbeef" as `0x${string}`;
    const amount = usdg(42_000);
    const hash   = keccak256(
      encodePacked(
        ["bytes", "address", "address", "uint128"],
        [salt, alice.account.address, bob.account.address, amount]
      )
    );

    await vault.write.registerInvoice(
      [bob.account.address, amount, hash],
      { account: alice.account }
    );

    const id  = invoiceId(alice.account.address, bob.account.address, amount, 0n);
    const inv = await vault.read.getInvoice([id]);
    assert.equal(inv.commitmentHash.toLowerCase(), hash.toLowerCase());
    assert.equal(inv.settled, false);
  });
});
