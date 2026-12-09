# BlockTicket — Project Report

**Course / Project:** Blockchain-Based Decentralized Concert Ticketing System  
**Group Members:** `[Add All Group Member Names & Roll Numbers Here]`  
**GitHub Repository:** https://github.com/FatimaRana77/BlockTicket *(Confirm repository name after creating it under `FatimaRana77`)*

---

## 1. Problem Statement & Overview

Traditional online concert ticketing suffers from ticket scalping, counterfeit QR/PDF passes, lack of artist revenue on secondary resales, and rug-pull risks if an event is cancelled after funds are collected.

**BlockTicket** addresses these issues with a Solidity smart contract (`contracts/ConcertTicket.sol`) paired with a high-contrast web frontend (`frontend/`), providing:

1. **Primary Sale Escrow & Pull-Pattern Refunds:** Ticket revenue is held inside the contract's `escrowBalance` until the organizer calls `completeEvent()` and withdraws via `withdrawEscrow()`. If an organizer calls `cancelEvent()`, ticket holders claim refunds directly via `claimRefund()` (protected by OpenZeppelin `ReentrancyGuard`).
2. **Per-Event Anti-Scalping Resale Caps:** Direct free transfers via `transferTicket()` revert on-chain. Resales are allowed only through `listTicketForResale()` within the organizer's chosen `maxResaleMarkupPercent` (bounded by an admin `globalMaxResaleMarkupPercent`).
3. **5% Organizer Royalty on Secondary Sales:** `buyResaleTicket()` sends 5% (`ORGANIZER_ROYALTY_PERCENT = 5`) to the event organizer and 95% to the seller.
4. **Role-Based Governance & Admin Safeguards:** Uses OpenZeppelin `AccessControl` (`DEFAULT_ADMIN_ROLE`, `ORGANIZER_ROLE`) and `Pausable`, plus `setBlacklist()`. Strict separation of concerns ensures the admin cannot withdraw escrow, cancel organizer events, or block refunds when paused.
5. **60-Second Dynamic Signed QR Passes:** Ticket owners sign `ticketId + timestamp` with their wallet key; gate scanners check signature recovery against the on-chain owner, verify ~60-second freshness, and call `redeemTicket()` to block double-entry.

---

## 2. Technology Stack

- **Smart Contracts:** Solidity `0.8.20`, OpenZeppelin Contracts (`AccessControl`, `Pausable`, `ReentrancyGuard`)
- **Development & Testing:** Hardhat `^2.19.0`, Hardhat Toolbox, Mocha / Chai
- **Frontend:** HTML5, CSS3 (`Space Grotesk` high-contrast editorial theme), JavaScript, `ethers.js v6.9.0`, `QRCode.js`
- **Local Serving:** PowerShell HTTP server (`server.ps1` / `run_server.bat`) on `http://localhost:3000` + Hardhat local node on `http://127.0.0.1:8545` (Chain ID `31337`)

---

## 3. Architecture & File Structure

```text
Block Ticket/
├── contracts/
│   ├── ConcertTicket.sol         # Main smart contract (escrow, roles, anti-scalp, check-in)
│   └── ReentrancyAttacker.sol    # Contract used to test reentrancy protection on refunds
├── frontend/
│   ├── index.html                # Login Gateway, Fan Portal, Organizer & Gate Portal, Modals
│   ├── styles.css                # High-contrast editorial agency theme (#FFFFFF, #F3F3F3, #191A23, #B5FF5C)
│   ├── app.js                    # Dual-portal logic, free local Hardhat wallet sync & dynamic QR signing
│   └── deployment.json           # Deployed contract address & chainId (31337)
├── scripts/
│   └── deploy.js                 # Deploys ConcertTicket, approves organizer, seeds 3 events
├── test/
│   ├── ConcertTicket.test.js     # Escrow, refunds, reentrancy, roles, anti-scalping tests (15 tests)
│   └── GateVerification.test.js  # Signed QR freshness & gate verification tests (4 tests)
├── hardhat.config.js             # Solidity 0.8.20 & network configuration
├── package.json                  # Project scripts and dependencies
├── requirements.txt              # System and package requirements reference
└── README.md                     # Objectives, features, dependencies, and setup instructions
```

---

## 4. Implemented vs. Simulated vs. Proposed

| Feature | Status | Details |
| :--- | :---: | :--- |
| Solidity Smart Contract (`ConcertTicket.sol`) | **Implemented** | Escrow, pull refunds, capped resale, 5% royalty, blocked direct transfer, `AccessControl`, `Pausable`, blacklist |
| Automated Hardhat Tests | **Implemented** | 19 tests across `ConcertTicket.test.js` (15) & `GateVerification.test.js` (4) |
| Local Hardhat Blockchain & Built-In Wallets | **Implemented** | Connects via `ethers.JsonRpcProvider("http://127.0.0.1:8545")` with pre-funded free test accounts (no MetaMask or paid ETH needed) |
| Cryptographic Dynamic QR Verification | **Implemented** | Signs `ticketId + timestamp` and checks 60s window & on-chain ownership/redemption |
| Email / Social Login & Offline Demo Mode | **Simulated** | Client-side deterministic wallet & in-memory data when the local Hardhat node is not running |
| Decentralized KYC / Stadium Seat Maps | **Proposed** | Future production upgrades |

---

## 5. Known Limitations

1. **Multi-Wallet Bypass (Sybil Attack):** Without real-world identity verification (KYC/DID), one user could create multiple wallets to bypass `maxPerWallet`.
2. **Local Network Deployment:** Tested and deployed against the local Hardhat network (`127.0.0.1:8545`); public deployment requires a live testnet/mainnet RPC and gas.
3. **Key Management:** Users who lose access to their private key cannot recover on-chain tickets via centralized support.

---

## 6. Verification & Working Screenshots

### Automated Smart Contract Tests (`npx hardhat test`)
- Verified **19 passing** tests (`15` in `test/ConcertTicket.test.js` + `4` in `test/GateVerification.test.js`).

### Application Screenshots *(Insert your captured screenshots below before exporting to PDF/Word)*

1. **Login Gateway (Fan vs. Organizer Role Selector + Free Test Wallet Option):**  
   `[Insert Screenshot 1: Login Gateway]`
2. **Fan Portal — Discover Concerts & Buy Pass:**  
   `[Insert Screenshot 2: Fan Portal]`
3. **My Ticket Vault & Dynamic 60s Signed QR Pass:**  
   `[Insert Screenshot 3: Ticket Stub & QR Modal]`
4. **Resale Marketplace (Anti-Scalping Cap & 5% Royalty Preview):**  
   `[Insert Screenshot 4: Resale Market & Modal]`
5. **Organizer & Gatekeeper Portal (Gate Scanner, KPI Strip, Events & Escrow):**  
   `[Insert Screenshot 5: Organizer Portal]`
6. **Hardhat Test Suite Output (`19 passing`):**  
   `[Insert Screenshot 6: Terminal Test Output]`
