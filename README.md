# 🎟️ BlockTicket: Decentralized Anti-Scalping Concert Ticketing System

BlockTicket is a fair, decentralized concert ticketing system built with Solidity, OpenZeppelin security primitives, and dynamic cryptographic passes. It eliminates predatory scalping bots, guarantees artist royalties, and blocks counterfeit passes through cryptographic time-bound verification.

---

## 📊 Implemented / Simulated / Proposed Feature Matrix

| Feature | Status | Description |
| :--- | :---: | :--- |
| **Solidity Smart Contract** | **Implemented** | Core contract running on Solidity 0.8.20 with reentrancy protection. |
| **Escrow & Refund System** | **Implemented** | Primary sale funds locked in escrow. Organizers withdraw after `completeEvent()`. Pull-pattern refunds via `claimRefund()`. |
| **Anti-Scalping Resale Caps** | **Implemented** | Per-event markup bounds set by organizer (capped by global admin ceiling). Reverts on gouged prices. |
| **Artist Secondary Royalty** | **Implemented** | 5% royalty fee automatically credited to the original artist/organizer wallet upon secondary resale. |
| **Direct Transfers Blocked** | **Implemented** | `transferTicket()` is explicitly disabled to prevent off-market cap evasion. |
| **AccessControl & Pausable** | **Implemented** | Admin approves organizers (`ORGANIZER_ROLE`), manages emergency pause, and blacklists malicious wallets. |
| **Cryptographic Dynamic QR** | **Implemented** | Verification of `ticketId + timestamp + wallet signature` with ~60s freshness window. |
| **Automated Unit Tests** | **Implemented** | 19 automated tests passing in Hardhat covering escrow, reentrancy, anti-scalp bounds, and signature verification. |
| **Frontend Live Web3 Mode** | **Implemented** | Connects to MetaMask / local blockchain node using `ethers.js`. |
| **Frontend In-Memory Simulation** | **Simulated** | Browser demo mode using client-side memory objects. **Does not execute real blockchain transactions.** |
| **Decentralized KYC / Identity** | **Proposed** | Biometric or government-backed zero-knowledge identity verification. |
| **Dynamic Seating Maps** | **Proposed** | Interactive SVG stadium seating selection. |

---

## ⚠️ Known Limitations

1. **Per-Wallet Limits can be Bypassed with Sybil Wallets**:
   - The contract enforces `maxTicketsPerWallet`. However, sophisticated scalpers can generate multiple Ethereum addresses to purchase tickets unless combined with identity verification or Gitcoin Passport/WorldID.
2. **Local / Private Network Environment**:
   - Currently deployed and tested against Hardhat local networks. Production deployments require deployment to Ethereum mainnet or L2 rollups (e.g. Arbitrum / Polygon) with real gas costs.
3. **No Centralized Identity / KYC**:
   - Ownership is tied purely to cryptographic private keys. Lost private keys cannot be recovered through a customer support hotline.

---

## 🚀 Running the Project

### 1. Run Automated Unit Tests (19 tests)
```bash
npx hardhat test
```

### 2. Launch Local Web Server
Double-click `run_server.bat` or run:
```powershell
powershell -ExecutionPolicy Bypass -File .\server.ps1
```
Then navigate in your browser to: **`http://localhost:3000`**

---

## 📂 Project Directory Structure

```text
├── contracts/
│   ├── ConcertTicket.sol         # Main BlockTicket contract (AccessControl, Escrow, Anti-Scalp)
│   └── ReentrancyAttacker.sol    # Exploit contract for testing reentrancy protection
├── test/
│   ├── ConcertTicket.test.js     # Stages B & C test suite (15 tests)
│   └── GateVerification.test.js  # Stage D Dynamic QR verification suite (4 tests)
├── frontend/
│   ├── index.html                # BlockTicket Web3 Portal
│   ├── styles.css                # Dark mode styling & ticket stub design
│   ├── app.js                    # Dynamic QR signing + Ethers.js + Simulation engine
│   └── deployment.json           # Active contract address
├── scripts/
│   └── deploy.js                 # Deployment & organizer seeding script
├── hardhat.config.js             # Compiler & network config
├── run_server.bat                # 1-click launcher
├── server.ps1                    # PowerShell local HTTP server
└── README.md                     # Documentation & specifications
```
