// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20}       from "./interfaces/IERC20.sol";
import {ICycleSolver} from "./ICycleSolver.sol";

/// @title  CycleClearVault
/// @notice Non-custodial multilateral USDG clearing vault.
///
///         Participants deposit Paxos USDG collateral, register directed invoice obligations,
///         and trigger atomic batch clearing. The Arbitrum Stylus `CycleSolver.rs` contract
///         identifies all cancellable cycles; this vault executes only the minimal residual
///         net USDG transfers, freeing trapped working capital.
///
/// @dev    Security invariant: sum(usdgCollateral[all participants]) is constant across any
///         `executeClearingBatch` call. No USDG is ever created or destroyed by this contract.
contract CycleClearVault {

    // ── Types ─────────────────────────────────────────────────────────────────

    struct Invoice {
        address debtor;
        address creditor;
        uint128 amount;          // USDG (6 decimals)
        bytes32 commitmentHash;  // keccak256(abi.encodePacked(salt, debtor, creditor, amount))
        bool    settled;
    }

    // ── State ─────────────────────────────────────────────────────────────────

    IERC20       public immutable usdg;
    ICycleSolver public           solver;
    address      public           owner;

    /// @dev  USDG collateral posted by each participant.
    mapping(address => uint256) public usdgCollateral;

    /// @dev  Invoice registry.
    mapping(bytes32 => Invoice) public invoices;

    /// @dev  Per-address nonce for deterministic invoiceId generation.
    mapping(address => uint256) public nonces;

    // ── Events ────────────────────────────────────────────────────────────────

    event Deposited(address indexed participant, uint256 amount);
    event Withdrawn(address indexed participant, uint256 amount);
    event InvoiceRegistered(
        bytes32 indexed invoiceId,
        address indexed debtor,
        address indexed creditor,
        uint128 amount,
        bytes32 commitmentHash
    );
    event BatchCleared(
        bytes32 indexed batchId,
        uint128 totalGross,
        uint128 totalCleared,
        uint128 netSettledUSDG,
        uint256 invoiceCount
    );
    event SolverUpdated(address indexed oldSolver, address indexed newSolver);

    // ── Errors ────────────────────────────────────────────────────────────────

    error Unauthorized();
    error ZeroAmount();
    error InvoiceNotFound(bytes32 invoiceId);
    error InvoiceAlreadySettled(bytes32 invoiceId);
    error InsufficientCollateral(address participant, uint256 required, uint256 available);
    error TooManyInvoices();
    error ParticipantNotInList(address participant);

    // ── Modifiers ─────────────────────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    // ── Constructor ───────────────────────────────────────────────────────────

    /// @param usdgAddress_   Paxos USDG token address (MockUSDG on Sepolia, real USDG on mainnet).
    /// @param solverAddress_ Arbitrum Stylus CycleSolver.rs contract address.
    constructor(address usdgAddress_, address solverAddress_) {
        require(usdgAddress_   != address(0), "Vault: zero usdg address");
        require(solverAddress_ != address(0), "Vault: zero solver address");
        usdg   = IERC20(usdgAddress_);
        solver = ICycleSolver(solverAddress_);
        owner  = msg.sender;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    /// @notice Swap the solver — e.g. point to upgraded Stylus contract or switch to baseline.
    function setSolver(address newSolver) external onlyOwner {
        require(newSolver != address(0), "Vault: zero address");
        emit SolverUpdated(address(solver), newSolver);
        solver = ICycleSolver(newSolver);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Vault: zero address");
        owner = newOwner;
    }

    // ── Collateral management ─────────────────────────────────────────────────

    /// @notice Deposit USDG into the non-custodial clearing pool.
    ///         Caller must `approve(vault, amount)` first.
    function depositUSDG(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        usdgCollateral[msg.sender] += amount;
        require(usdg.transferFrom(msg.sender, address(this), amount), "Vault: transferFrom failed");
        emit Deposited(msg.sender, amount);
    }

    /// @notice Withdraw unencumbered USDG collateral.
    function withdrawUSDG(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        uint256 bal = usdgCollateral[msg.sender];
        if (bal < amount) revert InsufficientCollateral(msg.sender, amount, bal);
        usdgCollateral[msg.sender] = bal - amount;
        require(usdg.transfer(msg.sender, amount), "Vault: transfer failed");
        emit Withdrawn(msg.sender, amount);
    }

    // ── Invoice registration ──────────────────────────────────────────────────

    /// @notice Record a directed invoice: msg.sender owes `creditor` `amount` USDG.
    /// @param creditor        Creditor address.
    /// @param amount          USDG amount (6 decimals, > 0).
    /// @param commitmentHash  Privacy commitment — pass `bytes32(0)` in Public Mode.
    /// @return invoiceId      Deterministic invoice identifier.
    function registerInvoice(
        address creditor,
        uint128 amount,
        bytes32 commitmentHash
    ) external returns (bytes32 invoiceId) {
        if (amount == 0) revert ZeroAmount();
        require(creditor != address(0) && creditor != msg.sender, "Vault: invalid creditor");

        uint256 nonce = nonces[msg.sender]++;
        invoiceId = keccak256(abi.encode(msg.sender, creditor, amount, nonce));

        invoices[invoiceId] = Invoice({
            debtor:         msg.sender,
            creditor:       creditor,
            amount:         amount,
            commitmentHash: commitmentHash,
            settled:        false
        });

        emit InvoiceRegistered(invoiceId, msg.sender, creditor, amount, commitmentHash);
    }

    // ── Batch clearing ────────────────────────────────────────────────────────

    /// @notice Atomically clear a batch of invoices via the Stylus solver, then settle net USDG.
    ///
    /// @param invoiceIds    Invoice IDs included in this batch (max 128).
    /// @param participants  Ordered address list — `participants[i]` = solver node index `i`.
    ///                      Every debtor and creditor across all invoiceIds must appear here.
    function executeClearingBatch(
        bytes32[] calldata invoiceIds,
        address[]  calldata participants
    ) external {
        uint256 invCount = invoiceIds.length;
        if (invCount == 0) revert ZeroAmount();
        if (invCount > 128) revert TooManyInvoices();

        uint256 nodeCount = participants.length;
        require(nodeCount >= 2 && nodeCount <= 64, "Vault: invalid participant count");

        // Build input arrays for the solver
        uint16[]  memory fromNodes = new uint16[](invCount);
        uint16[]  memory toNodes   = new uint16[](invCount);
        uint128[] memory amounts   = new uint128[](invCount);

        for (uint256 i; i < invCount; ++i) {
            bytes32 id      = invoiceIds[i];
            Invoice storage inv = invoices[id];
            if (inv.amount == 0) revert InvoiceNotFound(id);
            if (inv.settled)      revert InvoiceAlreadySettled(id);

            fromNodes[i] = uint16(_nodeIndex(participants, inv.debtor));
            toNodes[i]   = uint16(_nodeIndex(participants, inv.creditor));
            amounts[i]   = inv.amount;
        }

        // ── Call Stylus solver ────────────────────────────────────────────────
        (
            uint128 totalGross,
            uint128 totalCleared,
            uint16[] memory resFrom,
            uint16[] memory resTo,
            uint128[] memory resAmounts
        ) = solver.clearCycles(uint16(nodeCount), fromNodes, toNodes, amounts);

        // ── Mark invoices settled ─────────────────────────────────────────────
        for (uint256 i; i < invCount; ++i) {
            invoices[invoiceIds[i]].settled = true;
        }

        // ── Execute net residual USDG transfers (internal ledger only) ────────
        uint128 netSettled;
        for (uint256 i; i < resFrom.length; ++i) {
            address payer    = participants[resFrom[i]];
            address receiver = participants[resTo[i]];
            uint128 xfer     = resAmounts[i];
            if (xfer == 0) continue;

            uint256 payerBal = usdgCollateral[payer];
            if (payerBal < xfer) revert InsufficientCollateral(payer, xfer, payerBal);

            unchecked {
                usdgCollateral[payer]    -= xfer;
                usdgCollateral[receiver] += xfer;
            }
            netSettled += xfer;
        }

        bytes32 batchId = keccak256(abi.encode(invoiceIds, block.timestamp));
        emit BatchCleared(batchId, totalGross, totalCleared, netSettled, invCount);
    }

    // ── View helpers ──────────────────────────────────────────────────────────

    function getInvoice(bytes32 invoiceId) external view returns (Invoice memory) {
        return invoices[invoiceId];
    }

    function getCollateral(address participant) external view returns (uint256) {
        return usdgCollateral[participant];
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    function _nodeIndex(address[] calldata participants, address target)
        internal
        pure
        returns (uint256)
    {
        for (uint256 i; i < participants.length; ++i) {
            if (participants[i] == target) return i;
        }
        revert ParticipantNotInList(target);
    }
}
