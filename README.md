# BlockTicket — Fair Decentralized Concert Ticketing System

**BlockTicket** is a blockchain-based concert ticketing platform built with **Solidity (`0.8.20`)**, **OpenZeppelin** security contracts, **Hardhat**, and a high-contrast web frontend. It eliminates ticket scalping, prevents counterfeit passes, protects fan payments through escrow and refunds, and preserves artist royalties — **with zero real cryptocurrency cost and no browser wallet extension (MetaMask) required.**

---

## 🎯 Project Objectives

1. **Eliminate Ticket Scalping:** Prevent bots and scalpers from flipping tickets at inflated prices by enforcing per-event resale markup caps on-chain and blocking free off-market transfers.
2. **Protect Fans via Smart Contract Escrow:** Hold primary ticket payments in contract escrow until the organizer completes the event, while enabling direct pull-pattern refunds if an event is cancelled.
3. **Guarantee Artist Royalties:** Automatically route a **5% royalty** to the original organizer on every secondary resale.
4. **Prevent Counterfeit & Screenshot Tickets:** Issue dynamic cryptographic QR gate passes (`ticketId + timestamp + wallet signature`) with a 60-second freshness window and one-time on-chain redemption.
5. **Zero-Friction Student/User Demo:** Use free built-in local Hardhat test accounts (or automatic Browser Simulation fallback) instead of paid networks or MetaMask extensions.

---

## ✨ Key Features

- **Dual Portal Experience:**
  - **Fan / Attendee Portal:** Discover and search concerts, purchase tickets (stored in contract escrow), view interactive ticket stubs, generate 60-second signed QR entrance passes, claim refunds for cancelled events, and list/buy tickets within capped resale rules.
  - **Organizer & Gatekeeper Portal:** Monitor live KPIs (concerts, passes issued, locked escrow, released payouts), verify attendee QR signatures at the gate, deploy new concerts with custom resale caps, complete events to withdraw escrow, or cancel events to open refunds.
- **Built-In Free Test Wallets (No MetaMask Needed):**
  - Connects directly to a local Hardhat node (`http://127.0.0.1:8545`, Chain ID `31337`) using pre-funded free test accounts (`Fan #1`, `Fan #2`, and `Organizer` — each with `10,000` free local test ETH).
  - Automatically falls back to **Browser Simulation Mode** when the local Hardhat node is not running, so the UI always works cleanly.
- **Role-Based Governance & Admin Safeguards:**
  - OpenZeppelin `AccessControl` (`DEFAULT_ADMIN_ROLE`, `ORGANIZER_ROLE`), `Pausable`, and malicious wallet blacklisting (`setBlacklist()`).
  - Admin cannot withdraw escrow funds, cancel organizer events, or block fans from claiming refunds when paused.

---

## 📊 Implemented / Simulated / Proposed Matrix

| Feature | Status | Details |
| :--- | :---: | :--- |
| Solidity Smart Contract (`ConcertTicket.sol`) | **Implemented** | Escrow, `completeEvent()` / `withdrawEscrow()`, `cancelEvent()` / `claimRefund()` with `ReentrancyGuard`, configurable per-event resale caps, 5% royalty, blocked `transferTicket()` |
| Admin Governance & Safeguards | **Implemented** | OpenZeppelin `AccessControl` + `Pausable`, organizer approval/revocation, blacklist, global markup ceiling |
| Automated Hardhat Tests | **Implemented** | 19 tests across `test/ConcertTicket.test.js` (15 tests) and `test/GateVerification.test.js` (4 tests) |
| Local Hardhat Blockchain + Built-In Wallets | **Implemented** | Connects via `ethers.JsonRpcProvider("http://127.0.0.1:8545")` with zero MetaMask or paid ETH |
| Cryptographic Dynamic QR Gate Check-In | **Implemented** | Signs `ticketId + timestamp` with wallet key; scanner verifies signature, ~60s freshness, and one-time `redeemTicket()` |
| Email / Google Login & Offline Demo Mode | **Simulated** | Client-side deterministic wallets & in-memory data used when the local Hardhat node is offline |
| Decentralized KYC / Stadium Seat Maps | **Proposed** | Future upgrades for production deployment |

---

## 🛠️ Technologies Used

| Layer | Technology |
| :--- | :--- |
| **Smart Contracts** | Solidity `0.8.20`, OpenZeppelin Contracts (`AccessControl`, `Pausable`, `ReentrancyGuard`) |
| **Blockchain Environment** | Hardhat `^2.19.0`, Hardhat Toolbox `^4.0.0`, Local EVM Node (`127.0.0.1:8545`, Chain ID `31337`) |
| **Testing** | Mocha, Chai, Hardhat Ethers |
| **Frontend UI** | HTML5, CSS3 (`Space Grotesk` typography), Vanilla JavaScript |
| **Web3 & QR Libraries** | `ethers.js v6.9.0` (CDN), `qrcodejs v1.0.0` (CDN), Font Awesome `6.5.1` |
| **Local Hosting** | Windows PowerShell `HttpListener` (`server.ps1` / `run_server.bat`) |

---

## 📦 Required Dependencies & Installation Instructions

### Prerequisites
- **Node.js (v18 LTS or newer)** — includes `npm` (tested on Node.js `v26.13.1` and npm `11.20.0`). Download from [https://nodejs.org](https://nodejs.org) or install on Windows via:
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
- **Windows PowerShell** (pre-installed on Windows 10/11) to run the local frontend web server.

### NPM Dependencies (from `package.json` & `requirements.txt`)
- `@openzeppelin/contracts` (`^5.6.1`)
- `hardhat` (`^2.19.0`)
- `@nomicfoundation/hardhat-toolbox` (`^4.0.0`)

### Install Dependencies
Open a terminal inside the `Block Ticket` folder and run:
```bash
npm install
```
*(If PowerShell blocks `npm` scripts on Windows, run via Command Prompt `cmd` or `npm.cmd install`.)*

---

## 🚀 Instructions to Run the Project

### Option 1: Instant UI Launch (Easiest — Zero Extra Setup)
1. **Windows:** Double-click **`run_server.bat`** inside the project folder (or run `powershell -ExecutionPolicy Bypass -File .\server.ps1`).  
   **macOS / Linux:** Run `python3 -m http.server 3000 -d frontend` (or `npx --yes serve frontend -l 3000`).
2. Open **`http://localhost:3000`** in any browser.
3. Choose **Fan / Attendee** or **Organizer & Gate** on the login screen and click **Continue with Free Test Wallet** (or Email/Google).  
   *(Runs seamlessly in Browser Simulation Mode if no local Hardhat node is active.)*

### Option 2: Run with Real Local Hardhat Blockchain (Free Test ETH, No MetaMask)
1. **Terminal 1 — Start Local Blockchain Node:**
   ```bash
   npx hardhat node
   ```
   *(Starts 20 free local accounts with `10,000` test ETH each at `http://127.0.0.1:8545`.)*
2. **Terminal 2 — Deploy Contract & Seed 3 Sample Concerts:**
   ```bash
   npx hardhat run scripts/deploy.js --network localhost
   ```
   *(Saves the deployed contract address to `frontend/deployment.json`.)*
3. **Terminal 3 — Start Frontend Server:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\server.ps1
   ```
4. Open **`http://localhost:3000`**, click **Continue with Free Test Wallet**, and execute real on-chain purchases, capped resales (`Switch Fan #1 / #2`), dynamic QR verification, and escrow payouts with **$0 cost**.

### Option 3: Compile & Run Automated Smart Contract Tests
```bash
npx hardhat compile
npx hardhat test
```

---

## ⚠️ Known Limitations

1. **Sybil Multi-Wallet Bypass:** Without identity verification (KYC/DID), one person could create multiple wallets to bypass per-wallet ticket limits.
2. **Local Network Scope:** Configured for local Hardhat testing (`127.0.0.1:8545`); public deployment requires a live network RPC and real gas.
3. **Key Custody:** In real blockchain deployments, losing a private key means losing access to owned tickets.

---

## 📂 Project Directory Structure

```text
Block Ticket/
├── contracts/
│   ├── ConcertTicket.sol         # Core smart contract (escrow, roles, anti-scalp, check-in)
│   └── ReentrancyAttacker.sol    # Test contract verifying refund reentrancy protection
├── frontend/
│   ├── index.html                # Login Gateway, Fan Portal, Organizer & Gate Portal
│   ├── styles.css                # High-contrast editorial theme (#FFFFFF, #F3F3F3, #191A23, #B5FF5C)
│   ├── app.js                    # Local Hardhat wallet connector, dynamic QR & simulation engine
│   └── deployment.json           # Deployed contract address & chainId (31337)
├── scripts/
│   └── deploy.js                 # Deploys ConcertTicket, approves organizer, seeds 3 concerts
├── test/
│   ├── ConcertTicket.test.js     # Escrow, refund, reentrancy, roles & anti-scalp tests (15 tests)
│   └── GateVerification.test.js  # Signed QR freshness & gate verification tests (4 tests)
├── hardhat.config.js             # Solidity 0.8.20 & network config
├── package.json                  # Node dependencies & scripts
├── requirements.txt              # System & package requirements reference
├── REPORT.md                     # Project report template for submission
├── prepare_submission.bat        # Generates clean BlockTicket-Code.zip (without node_modules)
├── run_server.bat                # 1-click launcher for http://localhost:3000
├── server.ps1                    # Local HTTP static file server
└── README.md                     # Project documentation
```
