// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  ICycleSolver
/// @notice Solidity-compatible interface for the Arbitrum Stylus CycleSolver.rs contract.
///         Both the Rust/WASM deployment AND the pure-Solidity baseline implement this interface,
///         enabling like-for-like gas benchmarking on identical invoice graphs.
interface ICycleSolver {
    /// @notice Detect and cancel all directed cycles in the invoice obligation graph,
    ///         then compress residuals to at most N-1 net USDG transfers.
    ///
    /// @param numNodes   Number of unique participant address indices (2 ≤ N ≤ 64).
    /// @param fromNodes  Debtor node indices (parallel array with toNodes / amounts).
    /// @param toNodes    Creditor node indices.
    /// @param amounts    USDG obligation amounts (6-decimal precision, matching Paxos USDG).
    ///
    /// @return totalGross    Sum of all input invoice amounts before clearing.
    /// @return totalCleared  Gross debt eliminated without any token movement.
    /// @return resFrom       Residual transfer — payer node indices.
    /// @return resTo         Residual transfer — receiver node indices.
    /// @return resAmounts    Residual transfer — net USDG amounts to settle.
    function clearCycles(
        uint16 numNodes,
        uint16[] calldata fromNodes,
        uint16[] calldata toNodes,
        uint128[] calldata amounts
    )
        external
        view
        returns (
            uint128 totalGross,
            uint128 totalCleared,
            uint16[] memory resFrom,
            uint16[] memory resTo,
            uint128[] memory resAmounts
        );
}
