// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./interfaces/IERC20.sol";

/// @title  MockUSDG — Testnet-only mock of Paxos USDG
/// @notice Standard ERC-20 with 6 decimals (matching real Paxos USDG) plus a public
///         `faucet()` function so judges and the demo UI can mint test tokens on Arbitrum Sepolia.
///         On Arbitrum One mainnet, `CycleClearVault` uses the official Paxos USDG address instead.
contract MockUSDG is IERC20 {
    // ── ERC-20 metadata ──────────────────────────────────────────────────────
    string  public constant name     = "Mock Paxos USDG";
    string  public constant symbol   = "USDG";
    uint8   public constant decimals = 6;

    // ── Storage ───────────────────────────────────────────────────────────────
    uint256 private _totalSupply;
    mapping(address => uint256) private _balances;
    mapping(address => mapping(address => uint256)) private _allowances;

    address public immutable owner;

    // Faucet cap: 1,000,000 USDG per call (prevents griefing)
    uint256 public constant FAUCET_CAP = 1_000_000 * 10 ** 6;

    // ── Events ────────────────────────────────────────────────────────────────
    event Faucet(address indexed to, uint256 amount);

    // ── Constructor ───────────────────────────────────────────────────────────
    constructor() {
        owner = msg.sender;
        // Pre-mint 100M USDG to deployer for scripts/tests
        _mint(msg.sender, 100_000_000 * 10 ** 6);
    }

    // ── Faucet ────────────────────────────────────────────────────────────────
    /// @notice Mint up to 1,000,000 USDG to any address. For testnet use only.
    function faucet(address to, uint256 amount) external {
        require(amount <= FAUCET_CAP, "MockUSDG: exceeds faucet cap");
        _mint(to, amount);
        emit Faucet(to, amount);
    }

    // ── ERC-20 ────────────────────────────────────────────────────────────────
    function totalSupply() external view override returns (uint256) {
        return _totalSupply;
    }

    function balanceOf(address account) external view override returns (uint256) {
        return _balances[account];
    }

    function transfer(address to, uint256 amount) external override returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function allowance(address account, address spender) external view override returns (uint256) {
        return _allowances[account][spender];
    }

    function approve(address spender, uint256 amount) external override returns (bool) {
        _approve(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external override returns (bool) {
        uint256 currentAllowance = _allowances[from][msg.sender];
        require(currentAllowance >= amount, "MockUSDG: insufficient allowance");
        unchecked { _allowances[from][msg.sender] = currentAllowance - amount; }
        _transfer(from, to, amount);
        return true;
    }

    // ── Internal ──────────────────────────────────────────────────────────────
    function _transfer(address from, address to, uint256 amount) internal {
        require(from != address(0), "MockUSDG: transfer from zero address");
        require(to   != address(0), "MockUSDG: transfer to zero address");
        require(_balances[from] >= amount, "MockUSDG: insufficient balance");
        unchecked {
            _balances[from] -= amount;
            _balances[to]   += amount;
        }
        emit Transfer(from, to, amount);
    }

    function _mint(address to, uint256 amount) internal {
        require(to != address(0), "MockUSDG: mint to zero address");
        _totalSupply    += amount;
        _balances[to]   += amount;
        emit Transfer(address(0), to, amount);
    }

    function _approve(address account, address spender, uint256 amount) internal {
        _allowances[account][spender] = amount;
        emit Approval(account, spender, amount);
    }
}
