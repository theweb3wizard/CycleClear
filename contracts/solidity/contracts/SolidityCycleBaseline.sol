// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ICycleSolver} from "./ICycleSolver.sol";

/// @title  SolidityCycleBaseline
/// @notice Pure-Solidity implementation of the same cycle-canceling algorithm as CycleSolver.rs.
///         Exists SOLELY for gas benchmarking — to prove that the multilateral clearing problem
///         requires Arbitrum Stylus (Rust/WASM) for graphs beyond ~10 edges.
///
/// @dev    This contract implements the same interface as the Stylus deployment, so the frontend
///         and test suite can call `estimateGas` on both and display the Stylus vs. Solidity gauge.
///         DO NOT use in production — gas costs are prohibitive at scale.
contract SolidityCycleBaseline is ICycleSolver {
    uint256 private constant MAX_NODES     = 64;
    uint256 private constant MAX_ITER      = 500; // hard cap on cycle-finding iterations

    /// @inheritdoc ICycleSolver
    function clearCycles(
        uint16 numNodes,
        uint16[] calldata fromNodes,
        uint16[] calldata toNodes,
        uint128[] calldata amounts
    )
        external
        view
        override
        returns (
            uint128 totalGross,
            uint128 totalCleared,
            uint16[] memory resFrom,
            uint16[] memory resTo,
            uint128[] memory resAmounts
        )
    {
        require(numNodes >= 2 && numNodes <= MAX_NODES, "Baseline: invalid numNodes");
        require(
            fromNodes.length == toNodes.length && toNodes.length == amounts.length,
            "Baseline: array length mismatch"
        );

        uint256 n = uint256(numNodes);

        // ── Build adjacency matrix ────────────────────────────────────────────
        // adj[from][to] stored as a flat array: index = from * MAX_NODES + to
        uint128[] memory adj = new uint128[](MAX_NODES * MAX_NODES);

        for (uint256 i; i < fromNodes.length; ++i) {
            uint256 f = uint256(fromNodes[i]);
            uint256 t = uint256(toNodes[i]);
            require(f < n && t < n, "Baseline: node index out of range");
            totalGross += amounts[i];
            adj[f * MAX_NODES + t] += amounts[i];
        }

        // ── Iterative cycle cancellation (DFS-based, capped) ─────────────────
        uint256 iter;
        while (iter < MAX_ITER) {
            (bool found, uint16[] memory cycle) = _findCycleDFS(adj, n);
            if (!found) break;

            // Find minimum weight on cycle
            uint128 delta = type(uint128).max;
            for (uint256 k; k + 1 < cycle.length; ++k) {
                uint128 w = adj[uint256(cycle[k]) * MAX_NODES + uint256(cycle[k + 1])];
                if (w < delta) delta = w;
            }
            if (delta == 0) break;

            // Cancel delta from every edge in the cycle
            // totalCleared accumulates: delta * number_of_edges_in_cycle
            // because each edge in the cycle has `delta` worth of gross eliminated
            uint256 edgeCount = cycle.length - 1; // cycle includes repeated start node
            for (uint256 k; k + 1 < cycle.length; ++k) {
                adj[uint256(cycle[k]) * MAX_NODES + uint256(cycle[k + 1])] -= delta;
            }
            totalCleared += delta * uint128(edgeCount);
            ++iter;
        }

        // ── Net balance compression ───────────────────────────────────────────
        int256[] memory net = new int256[](n);
        for (uint256 f; f < n; ++f) {
            for (uint256 t; t < n; ++t) {
                uint128 w = adj[f * MAX_NODES + t];
                if (w > 0) {
                    net[int256(t) >= 0 ? t : t] += int256(uint256(w));
                    net[f] -= int256(uint256(w));
                }
            }
        }

        // Count non-zero residual transfers for array allocation
        uint256 resCount;
        {
            uint256 ci; uint256 di;
            int256[] memory cBal = new int256[](n);
            int256[] memory dBal = new int256[](n);
            uint256[] memory cIdx = new uint256[](n);
            uint256[] memory dIdx = new uint256[](n);
            uint256 cLen; uint256 dLen;
            for (uint256 i; i < n; ++i) {
                if (net[i] > 0) { cIdx[cLen] = i; cBal[cLen] = net[i]; ++cLen; }
                else if (net[i] < 0) { dIdx[dLen] = i; dBal[dLen] = -net[i]; ++dLen; }
            }
            ci = 0; di = 0;
            while (ci < cLen && di < dLen) {
                uint128 xfer = uint128(
                    cBal[ci] < dBal[di] ? uint256(cBal[ci]) : uint256(dBal[di])
                );
                if (xfer > 0) ++resCount;
                cBal[ci] -= int256(uint256(xfer));
                dBal[di] -= int256(uint256(xfer));
                if (cBal[ci] == 0) ++ci;
                if (dBal[di] == 0) ++di;
            }
        }

        resFrom    = new uint16[](resCount);
        resTo      = new uint16[](resCount);
        resAmounts = new uint128[](resCount);

        {
            int256[] memory cBal = new int256[](n);
            int256[] memory dBal = new int256[](n);
            uint256[] memory cIdx = new uint256[](n);
            uint256[] memory dIdx = new uint256[](n);
            uint256 cLen; uint256 dLen;
            for (uint256 i; i < n; ++i) {
                if (net[i] > 0) { cIdx[cLen] = i; cBal[cLen] = net[i]; ++cLen; }
                else if (net[i] < 0) { dIdx[dLen] = i; dBal[dLen] = -net[i]; ++dLen; }
            }
            uint256 ri; uint256 ci2; uint256 di2;
            while (ci2 < cLen && di2 < dLen) {
                uint128 xfer = uint128(
                    cBal[ci2] < dBal[di2] ? uint256(cBal[ci2]) : uint256(dBal[di2])
                );
                if (xfer > 0) {
                    resFrom[ri]    = uint16(dIdx[di2]);
                    resTo[ri]      = uint16(cIdx[ci2]);
                    resAmounts[ri] = xfer;
                    ++ri;
                }
                cBal[ci2] -= int256(uint256(xfer));
                dBal[di2] -= int256(uint256(xfer));
                if (cBal[ci2] == 0) ++ci2;
                if (dBal[di2] == 0) ++di2;
            }
        }
    }

    // ── Internal: DFS cycle finder ────────────────────────────────────────────
    function _findCycleDFS(uint128[] memory adj, uint256 n)
        internal
        pure
        returns (bool found, uint16[] memory cycle)
    {
        // state: 0=unvisited, 1=on-stack, 2=done
        uint8[]   memory state  = new uint8[](n);
        uint256[] memory parent = new uint256[](n);
        for (uint256 i; i < n; ++i) parent[i] = type(uint256).max;

        uint256[] memory stackNodes = new uint256[](n);
        uint256[] memory stackNext  = new uint256[](n); // next child to try
        uint256   top;

        for (uint256 start; start < n; ++start) {
            if (state[start] != 0) continue;

            top = 0;
            stackNodes[0] = start;
            stackNext[0]  = 0;
            state[start]  = 1;
            top = 1;

            while (top > 0) {
                uint256 node     = stackNodes[top - 1];
                uint256 nextChild = stackNext[top - 1];
                bool pushed = false;

                while (nextChild < n) {
                    if (adj[node * MAX_NODES + nextChild] > 0) {
                        uint256 child = nextChild;
                        stackNext[top - 1] = nextChild + 1;

                        if (state[child] == 1) {
                            // Cycle detected — reconstruct
                            cycle = _reconstructCycle(stackNodes, top, child);
                            return (true, cycle);
                        }
                        if (state[child] == 0) {
                            parent[child]   = node;
                            state[child]    = 1;
                            stackNodes[top] = child;
                            stackNext[top]  = 0;
                            ++top;
                            pushed = true;
                            break;
                        }
                    }
                    ++nextChild;
                }

                if (!pushed) {
                    state[stackNodes[top - 1]] = 2;
                    --top;
                }
            }
        }
        return (false, new uint16[](0));
    }

    function _reconstructCycle(
        uint256[] memory stackNodes,
        uint256 top,
        uint256 cycleNode
    ) internal pure returns (uint16[] memory cycle) {
        // Find position of cycleNode in stack
        uint256 pos;
        for (uint256 i; i < top; ++i) {
            if (stackNodes[i] == cycleNode) { pos = i; break; }
        }
        uint256 len = top - pos + 1;
        cycle = new uint16[](len);
        for (uint256 i; i < len - 1; ++i) {
            cycle[i] = uint16(stackNodes[pos + i]);
        }
        cycle[len - 1] = uint16(cycleNode);
    }
}
