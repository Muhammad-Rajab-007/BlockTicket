/**
 * BlockTicket - Dual Portal Logic (Fan vs Organizer/Gatekeeper)
 * Supports Built-in Free Local Hardhat Wallets (127.0.0.1:8545) and Browser Simulation Mode.
 * No MetaMask extension or real paid cryptocurrency required.
 */



const CONTRACT_ABI = [
  "event EventCreated(uint256 indexed eventId, string name, address indexed organizer, uint256 ticketPrice, uint256 totalCapacity, uint256 maxResaleMarkupPercent)",
  "event TicketMinted(uint256 indexed ticketId, uint256 indexed eventId, address indexed buyer, uint256 seatNumber, string tier)",
  "event TicketListedForResale(uint256 indexed ticketId, address indexed seller, uint256 price)",
  "event TicketResaleCancelled(uint256 indexed ticketId, address indexed seller)",
  "event TicketPurchasedOnResale(uint256 indexed ticketId, address indexed previousOwner, address indexed newOwner, uint256 price)",
  "event TicketRedeemed(uint256 indexed ticketId, uint256 indexed eventId, address indexed attendee)",

  "function createEvent(tuple(string name, string venue, string imageURI, uint256 eventTimestamp, uint256 eventEndTimestamp, uint256 ticketPrice, uint256 totalCapacity, uint256 maxPerWallet, uint256 maxResaleMarkupPercent) args) returns (uint256)",

  "function purchaseTicket(uint256 _eventId, string _tier) payable returns (uint256)",
  "function listTicketForResale(uint256 _ticketId, uint256 _resalePrice)",
  "function cancelResaleListing(uint256 _ticketId)",
  "function buyResaleTicket(uint256 _ticketId) payable",
  "function redeemTicket(uint256 _ticketId)",
  "function completeEvent(uint256 _eventId)",
  "function withdrawEscrow(uint256 _eventId)",
  "function cancelEvent(uint256 _eventId)",
  "function claimRefund(uint256 _ticketId)",

  "function fetchEvent(uint256 _eventId) view returns (tuple(uint256 id, address organizer, string name, string venue, string imageURI, uint256 eventTimestamp, uint256 eventEndTimestamp, uint256 ticketPrice, uint256 totalCapacity, uint256 ticketsSold, uint256 maxPerWallet, uint256 maxResaleMarkupPercent, uint8 status, uint256 escrowBalance, bool escrowWithdrawn))",

  "function getTicket(uint256 _ticketId) view returns (uint256 ticketId, uint256 eventId, uint256 seatNumber, string tier, bool isRedeemed, address currentOwner)",
  "function totalEvents() view returns (uint256)",
  "function totalTicketsMinted() view returns (uint256)",
  "function resaleListings(uint256 _ticketId) view returns (uint256 ticketId, address seller, uint256 price, bool isListed)",
  "function ticketRefunded(uint256 _ticketId) view returns (bool)",
  "function ownerOf(uint256 _ticketId) view returns (address)",
  "function resaleCount(uint256 _ticketId) view returns (uint256)",
  "function MAX_RESALES_PER_TICKET() view returns (uint256)"
];



// Current State
let selectedRole = "user"; // 'user' (Fan) or 'organizer'
let currentUser = null;
let isWeb3Live = false;
let userAddress = null;
let userBalanceETH = null;
let provider = null;
let signer = null;
let contract = null;
let contractAddress = null;
let expectedChainId = 31337;
const LOCAL_RPC_URL = "http://127.0.0.1:8545";
let activeFanAccountIndex = 2; // Hardhat #2 = Fan 1, #3 = Fan 2; #1 = Approved Organizer

let qrTimer = null;
let activeQrTicket = null;
let activeCategoryFilter = "all";

// Simulated fallback database (used when local Hardhat node is not running)
let simulatedEvents = [];
let simulatedTickets = [
  {
    ticketId: 101,
    eventId: 1,
    seatNumber: 142,
    tier: "VIP Lounge",
    isRedeemed: false,
    isRefunded: false,
    owner: "0x71C63F3248A8a912B9D907578D24E38914Ac849F",
    isListed: false,
    resalePrice: 0,
    resaleCount: 0
  },
  {
    ticketId: 102,
    eventId: 3,
    seatNumber: 620,
    tier: "General Admission",
    isRedeemed: false,
    isRefunded: false,
    owner: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    isListed: true,
    resalePrice: 0.085,
    resaleCount: 0
  }
];

let simulatedResales = [
  {
    ticketId: 102,
    eventId: 3,
    seatNumber: 620,
    tier: "General Admission",
    price: 0.085,
    seller: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    originalPrice: 0.08
  }
];
let currentSelectedEvent = null;
let currentSelectedTicketForResale = null;

// Initialize on page load
document.addEventListener("DOMContentLoaded", async () => {
  await loadSavedContractAddress();
  renderEvents();
  renderMyTickets();
  renderResaleMarket();
  renderOrgKpis();
  renderOrgEvents();
  setupTierSelector();
  await checkAuthOnStartup();
});

async function loadSavedContractAddress() {
  try {
    const res = await fetch("deployment.json");
    if (res.ok) {
      const data = await res.json();
      if (data.contractAddress) {
        contractAddress = data.contractAddress;
      }
      if (data.chainId) {
        expectedChainId = Number(data.chainId);
      }
    }
  } catch (err) {
    // deployment.json absent when running purely in offline demo mode
  }
}

// -------------------------------------------------------------
// ROLE SELECTION IN LOGIN SCREEN
// -------------------------------------------------------------

function selectLoginRole(role) {
  selectedRole = role;
  const userBtn = document.getElementById("roleBtnUser");
  const orgBtn = document.getElementById("roleBtnOrganizer");
  const pillText = document.getElementById("rolePillText");
  const submitBtn = document.getElementById("gatewaySubmitBtn");
  const footerNote = document.getElementById("gatewayFooterNote");

  if (role === "user") {
    userBtn.classList.add("active");
    orgBtn.classList.remove("active");
    pillText.innerHTML = `Signing in to: <strong>Fan / Attendee Portal</strong>`;
    submitBtn.innerHTML = `<i class="fa-solid fa-arrow-right-to-bracket"></i> Sign In to Fan Portal`;
    footerNote.innerHTML = `<i class="fa-solid fa-lock"></i> Free local test wallets — zero real money or external wallet extension needed.`;
  } else {
    orgBtn.classList.add("active");
    userBtn.classList.remove("active");
    pillText.innerHTML = `Signing in to: <strong>Organizer & Gatekeeper Portal</strong>`;
    submitBtn.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Sign In to Organizer Portal`;
    footerNote.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Organizer Portal: Manage events, escrow payouts, and live gate scanning.`;
  }
}

// -------------------------------------------------------------
// FREE BUILT-IN LOCAL HARDHAT WALLET CONNECTION (NO METAMASK)
// -------------------------------------------------------------

async function probeLocalHardhatRpc() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(LOCAL_RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: controller.signal
    });
    clearTimeout(timer);
    return res.ok;
  } catch (e) {
    clearTimeout(timer);
    return false;
  }
}


async function tryConnectLocalHardhat(role, accountIndex = null) {
  console.log("=== HARDHAT CONNECTION DIAGNOSTIC ===");
  console.log("Role:", role);
  console.log("Contract address:", contractAddress);
  console.log("RPC URL:", LOCAL_RPC_URL);

  try {
    if (!contractAddress) {
      throw new Error("Contract address is missing. Check deployment.json.");
    }

    const rpcAlive = await probeLocalHardhatRpc();

    if (!rpcAlive) {
      throw new Error("Hardhat RPC is not responding at " + LOCAL_RPC_URL);
    }

    const localProvider = new ethers.JsonRpcProvider(LOCAL_RPC_URL);

    const network = await localProvider.getNetwork();
    console.log("Network chain ID:", Number(network.chainId));

    if (Number(network.chainId) !== 31337) {
      throw new Error("Wrong network. Expected chain ID 31337.");
    }

    const code = await localProvider.getCode(contractAddress);

    if (!code || code === "0x") {
      throw new Error("No contract deployed at: " + contractAddress);
    }

    const idx = accountIndex !== null
      ? Number(accountIndex)
      : (role === "organizer" ? 1 : activeFanAccountIndex);

    const localSigner = await localProvider.getSigner(idx);
    const addr = await localSigner.getAddress();
    const balWei = await localProvider.getBalance(addr);

    provider = localProvider;
    signer = localSigner;
    userAddress = addr;
    userBalanceETH = Number(
      ethers.formatEther(balWei)
    ).toFixed(2);

    contract = new ethers.Contract(
      contractAddress,
      CONTRACT_ABI,
      signer
    );

    isWeb3Live = true;
    selectedRole = role;

    currentUser = {
      type: "local_node",
      name: role === "organizer"
        ? "Organizer Node"
        : `Fan Wallet #${idx}`,
      email: `Free Testnet (${userBalanceETH} ETH)`,
      walletAddress: addr,
      signer: signer,
      role: role,
      accountIndex: idx
    };

    console.log("Connected wallet:", addr);
    console.log("Wallet balance:", userBalanceETH);
    console.log("Contract:", contract.target);

    saveSession(currentUser);
    routeToPortal(role);
    await syncFromBlockchain();

    console.log("=== CONNECTION SUCCESSFUL ===");
    return true;

  } catch (err) {
    console.error("=== HARDHAT CONNECTION FAILED ===", err);

    isWeb3Live = false;
    provider = null;
    signer = null;
    contract = null;
    userAddress = null;

    showToast(
      "Hardhat connection failed: " + err.message,
      "error"
    );

    return false;
  }
}


async function connectLocalNodeDirectly(role, accountIndex) {
  console.log("Organizer/Fan local connection button clicked:", role, accountIndex);

  try {
    showToast("Connecting to local Hardhat blockchain...", "info");

    const connected = await tryConnectLocalHardhat(role, accountIndex);

    if (!connected) {
      showToast(
        "Connection failed. Check Hardhat node, deployment address and contract.",
        "error"
      );
      console.error("Local Hardhat connection returned false.");
      return;
    }

    showToast(
      `Connected to Hardhat: ${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`,
      "success"
    );

  } catch (error) {
    console.error("Local Hardhat connection error:", error);
    showToast(
      error.message || "Unexpected Hardhat connection error.",
      "error"
    );
  }
}

async function handleLocalWalletAuth() {
  const connected = await tryConnectLocalHardhat(selectedRole);
  if (connected) {
    showToast(`Connected to free local Hardhat chain as ${currentUser.name}!`, "success");
    return;
  }

  // Fallback to free in-browser test wallet when Hardhat node is not running
  isWeb3Live = false;
  contract = null;
  const idx = selectedRole === "organizer" ? 1 : activeFanAccountIndex;
  const seed = selectedRole === "organizer" ? "sim_organizer_wallet" : `sim_fan_wallet_${idx}`;
  const wallet = generateDeterministicWallet(seed);
  const fanLabel = idx === 3 ? "Fan Wallet #2" : "Fan Wallet #1";

  currentUser = {
    type: "sim_wallet",
    name: selectedRole === "organizer" ? "Organizer Demo" : fanLabel,
    email: "Browser Simulation (Free Demo)",
    walletAddress: wallet.address,
    privateKey: wallet.privateKey,
    signer: wallet.walletInstance,
    role: selectedRole,
    accountIndex: idx
  };

  userAddress = wallet.address;
  saveSession(currentUser);
  routeToPortal(selectedRole);
  showToast(`Started in free Browser Simulation Mode as ${currentUser.name}.`, "info");
}

async function toggleFanDemoAccount() {
  activeFanAccountIndex = activeFanAccountIndex === 2 ? 3 : 2;
  const connected = await tryConnectLocalHardhat("user", activeFanAccountIndex);
  if (connected) {
    showToast(`Switched to ${currentUser.name} (${userBalanceETH} test ETH)`, "success");
    return;
  }

  

  // Fallback switch in Browser Simulation Mode
  isWeb3Live = false;
  contract = null;
  const wallet = generateDeterministicWallet(`sim_fan_wallet_${activeFanAccountIndex}`);
  const fanLabel = activeFanAccountIndex === 3 ? "Fan Wallet #2" : "Fan Wallet #1";
  currentUser = {
    type: "sim_wallet",
    name: fanLabel,
    email: "Browser Simulation (Free Demo)",
    walletAddress: wallet.address,
    privateKey: wallet.privateKey,
    signer: wallet.walletInstance,
    role: "user",
    accountIndex: activeFanAccountIndex
  };
  userAddress = wallet.address;
  saveSession(currentUser);
  routeToPortal("user");
  showToast(`Switched to ${fanLabel} (Browser Simulation).`, "info");
}





async function syncFromBlockchain() {
  if (!isWeb3Live || !contract) return;

  try {
    const evCount = Number(await contract.totalEvents());
    const statusLabels = ["Active", "Completed", "Cancelled"];
    const onChainEvents = [];

    for (let i = 1; i <= evCount; i++) {
      const ev = await contract.fetchEvent(i);
      const tsMs = Number(ev.eventTimestamp) * 1000;
      const endTsMs = Number(ev.eventEndTimestamp) * 1000;

      onChainEvents.push({
        id: Number(ev.id),
        name: ev.name,
        venue: ev.venue,
        category: inferEventCategory(ev.name),
        imageURI: ev.imageURI || "https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?auto=format&fit=crop&w=1200&q=80",
        date: new Date(tsMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        timestamp: tsMs,
        eventEndTimestamp: endTsMs,
        endDate: new Date(endTsMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        priceETH: Number(ethers.formatEther(ev.ticketPrice)),
        capacity: Number(ev.totalCapacity),
        sold: Number(ev.ticketsSold),
        maxPerWallet: Number(ev.maxPerWallet),
        maxResaleMarkupPercent: Number(ev.maxResaleMarkupPercent),
        organizer: ev.organizer,
        status: statusLabels[Number(ev.status)] || "Active",
        escrowBalanceETH: Number(ethers.formatEther(ev.escrowBalance)),
        escrowWithdrawn: ev.escrowWithdrawn
      });
    }

    const tixCount = Number(await contract.totalTicketsMinted());
    const onChainTickets = [];
    const onChainResales = [];

    for (let j = 1; j <= tixCount; j++) {
      const t = await contract.getTicket(j);
      const listing = await contract.resaleListings(j);
      const refunded = await contract.ticketRefunded(j);
      const resaleCount = Number(await contract.resaleCount(j));

      const tid = Number(t[0]);
      const eid = Number(t[1]);
      const seat = Number(t[2]);
      const tier = t[3];
      const redeemed = t[4];
      const owner = t[5];
      const isListed = listing[3];
      const listingPriceETH = Number(ethers.formatEther(listing[2]));

      onChainTickets.push({
        ticketId: tid,
        eventId: eid,
        seatNumber: seat,
        tier: tier,
        isRedeemed: redeemed,
        isRefunded: refunded,
        resaleCount: resaleCount,
        owner: owner,
        isListed: isListed,
        resalePrice: isListed ? listingPriceETH : 0
      });

      if (isListed) {
        const parentEv = onChainEvents.find(e => e.id === eid);

        onChainResales.push({
          ticketId: tid,
          eventId: eid,
          seatNumber: seat,
          tier: tier,
          price: listingPriceETH,
          seller: listing[1],
          originalPrice: parentEv ? parentEv.priceETH : listingPriceETH
        });
      }
    }

    simulatedEvents = onChainEvents;
    simulatedTickets = onChainTickets;
    simulatedResales = onChainResales;

    if (provider && userAddress) {
      const balWei = await provider.getBalance(userAddress);
      userBalanceETH = Number(ethers.formatEther(balWei)).toFixed(2);

      if (currentUser && currentUser.type === "local_node") {
        currentUser.email = `Free Testnet (${userBalanceETH} ETH)`;
      }
    }

    updateWalletNavButtons();
    updateFanHeader();
    updateOrganizerHeader();
    renderEvents();
    renderMyTickets();
    renderResaleMarket();
    renderOrgEvents();

  } catch (err) {
    console.warn("Could not read on-chain state from local Hardhat node:", err);
  }
}


function inferEventCategory(name) {
  const lower = (name || "").toLowerCase();
  if (lower.includes("symphony") || lower.includes("orchestra") || lower.includes("jazz")) return "classical";
  if (lower.includes("electric") || lower.includes("cyber") || lower.includes("edm")) return "electronic";
  return "rock";
}

// -------------------------------------------------------------
// AUTHENTICATION LOGIC (Web2 Simulation vs Free Local Hardhat Node)
// -------------------------------------------------------------

function generateDeterministicWallet(seedString) {
  try {
    const hash = ethers.keccak256(ethers.toUtf8Bytes(seedString + "_BLOCKTICKET_SALT"));
    const wallet = new ethers.Wallet(hash);
    return {
      address: wallet.address,
      privateKey: wallet.privateKey,
      walletInstance: wallet
    };
  } catch (e) {
    const randomWallet = ethers.Wallet.createRandom();
    return {
      address: randomWallet.address,
      privateKey: randomWallet.privateKey,
      walletInstance: randomWallet
    };
  }
}

async function checkAuthOnStartup() {
  const saved = localStorage.getItem("blockticket_user_session");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.type === "local_node") {
        if (parsed.role === "user" && parsed.accountIndex) {
          activeFanAccountIndex = parsed.accountIndex;
        }
        const restored = await tryConnectLocalHardhat(parsed.role || "user", parsed.accountIndex ?? null);
        if (restored) return;
      } else {
        let simSeed = null;
        if (parsed.type === "sim_wallet") {
          if (parsed.role === "user" && parsed.accountIndex) {
            activeFanAccountIndex = parsed.accountIndex;
          }
          simSeed = parsed.role === "organizer"
            ? "sim_organizer_wallet"
            : `sim_fan_wallet_${parsed.accountIndex || activeFanAccountIndex}`;
        } else if (parsed.type === "social") {
          const mockEmail = parsed.role === "organizer" ? "events.mgmt@livevenue.com" : "alex.fan@gmail.com";
          simSeed = mockEmail + "_GOOGLE_TOKEN";
        } else if (parsed.type === "email" && parsed.email) {
          simSeed = parsed.email.toLowerCase() + "_RESTORED";
        }

        if (simSeed) {
          const wallet = generateDeterministicWallet(simSeed);
          currentUser = {
            ...parsed,
            walletAddress: wallet.address,
            signer: wallet.walletInstance,
            role: parsed.role || "user"
          };
          userAddress = currentUser.walletAddress;
          routeToPortal(currentUser.role);
          return;
        }
      }
    } catch (e) {}
  }

  showLoginScreen();
}

function showLoginScreen() {
  document.getElementById("loginScreen").classList.remove("hidden");
  document.getElementById("fanPortalWrapper").classList.add("hidden");
  document.getElementById("organizerPortalWrapper").classList.add("hidden");
}

function routeToPortal(role) {
  document.getElementById("loginScreen").classList.add("hidden");
  updateWalletNavButtons();

  if (role === "organizer") {
    document.getElementById("organizerPortalWrapper").classList.remove("hidden");
    document.getElementById("fanPortalWrapper").classList.add("hidden");
    updateOrganizerHeader();
    renderOrgEvents();
  } else {
    document.getElementById("fanPortalWrapper").classList.remove("hidden");
    document.getElementById("organizerPortalWrapper").classList.add("hidden");
    updateFanHeader();
    renderMyTickets();
  }
}

function updateWalletNavButtons() {
  const fanBtn = document.getElementById("fanLocalNodeBtn");
  const fanText = document.getElementById("fanLocalNodeBtnText");
  const orgBtn = document.getElementById("orgLocalNodeBtn");
  const orgText = document.getElementById("orgLocalNodeBtnText");

  if (isWeb3Live && userAddress) {
    const fanNum = activeFanAccountIndex === 3 ? "#2" : "#1";
    const fanLabel = userBalanceETH !== null ? `Local Chain • Fan ${fanNum} (${userBalanceETH} ETH)` : `Local Chain • Fan ${fanNum}`;
    const orgLabel = userBalanceETH !== null ? `Local Chain • ${userBalanceETH} ETH` : "Local Chain Live";
    if (fanBtn && fanText) {
      fanBtn.classList.add("connected");
      fanText.innerText = fanLabel;
    }
    if (orgBtn && orgText) {
      orgBtn.classList.add("connected");
      orgText.innerText = orgLabel;
    }
  } else {
    const fanNum = activeFanAccountIndex === 3 ? "#2" : "#1";
    if (fanBtn && fanText) {
      fanBtn.classList.remove("connected");
      fanText.innerText = `Switch Fan (${fanNum}) / Chain`;
    }
    if (orgBtn && orgText) {
      orgBtn.classList.remove("connected");
      orgText.innerText = "Connect Local Chain";
    }
  }
}

function handleEmailAuth(e) {
  e.preventDefault();
  const email = document.getElementById("gatewayEmail").value.trim();
  const password = document.getElementById("gatewayPassword").value;

  if (!email || !password) {
    showToast("Please enter both email and password", "error");
    return;
  }

  isWeb3Live = false;
  contract = null;
  const embeddedWallet = generateDeterministicWallet(email.toLowerCase() + password);

  currentUser = {
    type: "email",
    name: email.split("@")[0],
    email: email,
    walletAddress: embeddedWallet.address,
    privateKey: embeddedWallet.privateKey,
    signer: embeddedWallet.walletInstance,
    role: selectedRole
  };

  userAddress = embeddedWallet.address;
  saveSession(currentUser);
  routeToPortal(selectedRole);
  showToast(`Welcome, ${currentUser.name}! Logged in as ${selectedRole.toUpperCase()} (Browser Simulation).`, "success");
}

function handleSocialLogin(providerName) {
  isWeb3Live = false;
  contract = null;
  const mockEmail = selectedRole === "organizer" ? "events.mgmt@livevenue.com" : "alex.fan@gmail.com";
  const name = selectedRole === "organizer" ? "Live Venue Organizer" : "Alex Johnson";
  const embeddedWallet = generateDeterministicWallet(mockEmail + "_GOOGLE_TOKEN");

  currentUser = {
    type: "social",
    name: name,
    email: mockEmail,
    walletAddress: embeddedWallet.address,
    privateKey: embeddedWallet.privateKey,
    signer: embeddedWallet.walletInstance,
    role: selectedRole
  };

  userAddress = embeddedWallet.address;
  saveSession(currentUser);
  routeToPortal(selectedRole);
  showToast(`Signed in via ${providerName} as ${selectedRole.toUpperCase()} (Browser Simulation)!`, "success");
}

function updateFanHeader() {
  if (!currentUser) return;
  document.getElementById("fanDisplayName").innerText = currentUser.name;
  document.getElementById("fanWalletAddr").innerText = `${currentUser.walletAddress.slice(0, 6)}...${currentUser.walletAddress.slice(-4)}`;
  document.getElementById("fanAvatar").innerText = currentUser.name.charAt(0).toUpperCase();
  const modeTag = isWeb3Live ? "Free Local Hardhat Chain" : "Browser Simulation Mode";
  document.getElementById("fanNoticeText").innerHTML = `${modeTag}: <strong>${currentUser.email}</strong> • Wallet: <code class="notice-wallet-code">${currentUser.walletAddress}</code>`;
}

function updateOrganizerHeader() {
  if (!currentUser) return;
  document.getElementById("orgDisplayName").innerText = currentUser.name;
  document.getElementById("orgWalletAddr").innerText = `${currentUser.walletAddress.slice(0, 6)}...${currentUser.walletAddress.slice(-4)}`;
  document.getElementById("orgAvatar").innerText = "O";
  const modeTag = isWeb3Live ? "Free Local Hardhat Chain" : "Browser Simulation Mode";
  document.getElementById("orgNoticeText").innerHTML = `${modeTag}: <strong>${currentUser.email}</strong> • Gate Address: <code class="notice-wallet-code">${currentUser.walletAddress}</code>`;
}

function handleLogout() {
  currentUser = null;
  userAddress = null;
  userBalanceETH = null;
  isWeb3Live = false;
  provider = null;
  signer = null;
  contract = null;
  localStorage.removeItem("blockticket_user_session");
  updateWalletNavButtons();
  selectLoginRole("user");
  showLoginScreen();
  showToast("You have been signed out.", "info");
}

function saveSession(user) {
  const session = {
    type: user.type,
    name: user.name,
    email: user.email,
    walletAddress: user.walletAddress,
    role: user.role,
    accountIndex: user.accountIndex
  };
  localStorage.setItem("blockticket_user_session", JSON.stringify(session));
}

// -------------------------------------------------------------
// FAN & ORGANIZER PORTAL TAB SWITCHERS
// -------------------------------------------------------------

function switchFanTab(tabId) {
  document.querySelectorAll("#fanPortalWrapper .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  document.querySelectorAll("#fanPortalWrapper .tab-content").forEach(tab => {
    tab.classList.toggle("active", tab.id === `tab-${tabId}`);
  });
}

function switchOrgTab(tabId) {
  document.querySelectorAll("#organizerPortalWrapper .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.orgtab === tabId);
  });
  document.querySelectorAll("#organizerPortalWrapper .org-tab-content").forEach(tab => {
    tab.classList.toggle("active", tab.id === `orgtab-${tabId}`);
  });
}

// -------------------------------------------------------------
// COMMON DAPP LOGIC (Purchases, Tickets, Marketplace)
// -------------------------------------------------------------

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  let icon = type === "success" ? "fa-circle-check" : type === "error" ? "fa-circle-exclamation" : "fa-circle-info";
  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function renderEvents(filter = activeCategoryFilter) {
  const container = document.getElementById("eventsGrid");
  if (!container) return;
  container.innerHTML = "";

  const searchInput = document.getElementById("eventSearchInput");
  const query = searchInput ? searchInput.value.trim().toLowerCase() : "";

  const filtered = simulatedEvents.filter(e => {
    const matchesCat = filter === "all" || e.category === filter;
    const matchesQuery = !query || e.name.toLowerCase().includes(query) || e.venue.toLowerCase().includes(query);
    return matchesCat && matchesQuery;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state empty-state-span">
        <div class="empty-icon"><i class="fa-solid fa-magnifying-glass"></i></div>
        <h3>No matching concerts</h3>
        <p>Try clearing your search filter to explore all live events.</p>
      </div>
    `;
    return;
  }

  filtered.forEach(event => {
    const percentSold = Math.min(100, Math.round((event.sold / event.capacity) * 100));
    const isSoldOut = event.sold >= event.capacity || event.status !== "Active";

    const card = document.createElement("div");
    card.className = "event-card";
    card.innerHTML = `
      <div class="event-image-box">
        <img src="${event.imageURI}" alt="${event.name}" class="event-image">
        <span class="event-badge-tag">${event.category.toUpperCase()}</span>
        <span class="event-price-tag">${event.priceETH} ETH</span>
      </div>
      <div class="event-card-body">
        <h3 class="event-title">${event.name}</h3>
        <div class="event-meta">
          <div class="meta-row"><i class="fa-solid fa-location-dot"></i><span>${event.venue}</span></div>
          <div class="meta-row"><i class="fa-solid fa-calendar-days"></i><span>${event.date}</span></div>
        </div>
        <div class="capacity-tracker">
          <div class="capacity-info">
            <span>Passes Claimed</span>
            <span>${event.sold} / ${event.capacity} (${percentSold}%)</span>
          </div>
          <div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${percentSold}%;"></div></div>
        </div>
        <div class="event-card-footer">
          <div>
            <small class="card-muted-label">Anti-Scalp Cap</small>
            <span class="card-cap-value"><i class="fa-solid fa-shield-check"></i> Max +${event.maxResaleMarkupPercent}% Resale</span>
          </div>
          <button class="btn btn-primary btn-sm card-action-btn" ${isSoldOut ? 'disabled' : ''} onclick="openBuyModal('${event.id ?? event.eventId}')">
            ${event.status === "Cancelled" ? 'Cancelled' : event.sold >= event.capacity ? 'Sold Out' : '<i class="fa-solid fa-ticket"></i> Buy Pass'}
          </button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function filterEvents(category) {
  activeCategoryFilter = category;
  document.querySelectorAll(".btn-filter").forEach(btn => {
    btn.classList.toggle("active", btn.textContent.toLowerCase().includes(category) || (category === 'all' && btn.textContent.includes('All')));
  });
  renderEvents(category);
}

function toggleProcessStep(index) {
  const items = document.querySelectorAll("#processAccordion .process-item");
  items.forEach((item, idx) => {
    const isTarget = idx === index;
    const willBeActive = isTarget ? !item.classList.contains("active") : false;
    item.classList.toggle("active", willBeActive);
    const icon = item.querySelector(".process-toggle-btn i");
    if (icon) {
      icon.className = willBeActive ? "fa-solid fa-minus" : "fa-solid fa-plus";
    }
  });
}


function openBuyModal(eventId) {
  const event = simulatedEvents.find(
    e => String(e.id ?? e.eventId) === String(eventId)
  );

  if (!event) {
    console.error("Buy modal event lookup failed:", {
      requestedEventId: eventId,
      availableEvents: simulatedEvents.map(e => ({
        id: e.id,
        eventId: e.eventId,
        name: e.name
      }))
    });
    showToast("Event not found. Check console for event IDs.", "error");
    return;
  }

  currentSelectedEvent = event;

  document.getElementById("buyModalTitle").innerText =
    `Purchase Pass: ${event.name}`;

  document.getElementById("buyModalEventSummary").innerHTML = `
    <h4>${event.name}</h4>
    <p class="modal-summary-meta">${event.venue} • ${event.date}</p>
    <p class="modal-summary-wallet">
      Recipient: ${currentUser ? currentUser.email : "You"}
    </p>
  `;

  document.getElementById("modalTicketPrice").innerText =
    `${event.priceETH} ETH (Held in Escrow)`;

  document.getElementById("modalTotalPayment").innerText =
    `${event.priceETH} ETH`;

  openModal("buyModal");
}


function setupTierSelector() {
  const options = document.querySelectorAll(".tier-option");
  options.forEach(opt => {
    opt.addEventListener("click", () => {
      options.forEach(o => o.classList.remove("active"));
      opt.classList.add("active");
      const radio = opt.querySelector("input");
      if (radio) radio.checked = true;
    });
  });
}




async function executeBuyTicket() {
  if (!currentSelectedEvent || !currentUser) {
    showToast("Please select an event and connect your wallet.", "error");
    return;
  }

  const selectedTierInput = document.querySelector(
    'input[name="tierSelect"]:checked'
  );

  if (!selectedTierInput) {
    showToast("Please select a ticket tier.", "error");
    return;
  }

  const eventId = Number(currentSelectedEvent.id);
  const price = Number(currentSelectedEvent.priceETH);
  const selectedTier = selectedTierInput.value;

  if (!Number.isInteger(eventId) || !Number.isFinite(price) || price <= 0) {
    showToast("Invalid event ID or ticket price.", "error");
    return;
  }

  if (isWeb3Live && contract) {
    try {
      const priceWei = ethers.parseEther(price.toString());

      showToast("Purchasing ticket on blockchain...", "info");

      const tx = await contract.purchaseTicket(
        eventId,
        selectedTier,
        { value: priceWei }
      );

      await tx.wait();
      await syncFromBlockchain();

      showToast("Ticket purchased successfully!", "success");
      closeModal("buyModal");
      switchFanTab("tickets");
      return;

    } catch (err) {
      console.error("Blockchain ticket purchase error:", err);

      showToast(
        "Ticket purchase failed: " +
        (err.reason || err.shortMessage || err.message),
        "error"
      );
      return;
    }
  }

  // Browser simulation mode
  const event = simulatedEvents.find(
    e => Number(e.id) === eventId
  );

  if (!event) {
    showToast("Event not found.", "error");
    return;
  }

  if (event.status !== "Active") {
    showToast("This event is not available for purchase.", "error");
    return;
  }

  if (event.sold >= event.capacity) {
    showToast("This event is sold out.", "error");
    return;
  }

  const newTicketId = Math.max(
    100,
    ...simulatedTickets.map(t => Number(t.ticketId) || 0)
  ) + 1;

  simulatedTickets.push({
    ticketId: newTicketId,
    eventId,
    seatNumber: event.sold + 1,
    tier: selectedTier,
    isRedeemed: false,
    isRefunded: false,
    owner: currentUser.walletAddress,
    isListed: false,
    resalePrice: 0,
    resaleCount: 0
  });

  event.sold++;
  event.escrowBalanceETH =
    (event.escrowBalanceETH || 0) + price;

  renderMyTickets();
  renderEvents();
  renderOrgEvents();

  closeModal("buyModal");

  showToast("Ticket purchased successfully! (Simulation only)", "success");
  switchFanTab("tickets");
}



function switchTab(tabId) {
  switchFanTab(tabId);
}


function renderMyTickets() {
  const container = document.getElementById("myTicketsGrid");
  const noPrompt = document.getElementById("noTicketsPrompt");
  const badge = document.getElementById("myTicketBadge");
  if (!container) return;

  const visibleTickets = currentUser
    ? simulatedTickets.filter(t => t.owner.toLowerCase() === currentUser.walletAddress.toLowerCase())
    : simulatedTickets;

  container.innerHTML = "";
  badge.innerText = visibleTickets.length;
  badge.classList.toggle("hidden", visibleTickets.length === 0);

  if (visibleTickets.length === 0) {
    noPrompt.classList.remove("hidden");
    return;
  }
  noPrompt.classList.add("hidden");

  visibleTickets.forEach(ticket => {
    const event = simulatedEvents.find(e => e.id === ticket.eventId) || {
      name: "Concert Event",
      venue: "Venue",
      priceETH: 0.05,
      status: "Active"
    };

    const resaleCount = Number(ticket.resaleCount || 0);

    const isCancelled = event.status === "Cancelled";
    let statusClass = "status-active";
    let statusText = "Active Entrance Pass";

    if (ticket.isRefunded) {
      statusClass = "status-redeemed";
      statusText = "Refunded";
    } else if (isCancelled) {
      statusClass = "status-resale";
      statusText = "Event Cancelled (Refund Ready)";
    } else if (ticket.isRedeemed) {
      statusClass = "status-redeemed";
      statusText = "Redeemed / Used";
    } else if (ticket.isListed) {
      statusClass = "status-resale";
      statusText = `Listed: ${ticket.resalePrice} ETH`;
    }

    const stub = document.createElement("div");
    stub.className = "ticket-stub";

    stub.innerHTML = `
      <div class="ticket-header">
        <div>
          <span class="ticket-type-label">BlockTicket Pass</span>
          <h4 class="ticket-id-title">ID #${ticket.ticketId}</h4>
        </div>
        <span class="ticket-badge-pill ${statusClass}">${statusText}</span>
      </div>

      <div class="ticket-body">
        <h3 class="ticket-title">${event.name}</h3>
        <p class="ticket-venue"><i class="fa-solid fa-location-dot"></i> ${event.venue}</p>

        <div class="ticket-spec-grid">
          <div class="spec-cell"><small>Tier</small><span>${ticket.tier}</span></div>
          <div class="spec-cell"><small>Seat</small><span>#${ticket.seatNumber}</span></div>
          <div class="spec-cell"><small>Face Value</small><span>${event.priceETH} ETH</span></div>
          <div class="spec-cell"><small>Resales</small><span>${resaleCount}/2</span></div>
        </div>

        <div class="ticket-actions">
          ${isCancelled && !ticket.isRefunded ? `
            <button class="btn btn-primary btn-block btn-sm" onclick="claimRefund(${ticket.ticketId})">
              <i class="fa-solid fa-hand-holding-dollar"></i> Claim Refund (${event.priceETH} ETH)
            </button>
          ` : `
            <button class="btn btn-outline btn-block btn-sm" onclick="openDynamicQrModal(${ticket.ticketId})">
              <i class="fa-solid fa-qrcode"></i> Dynamic QR Pass
            </button>

            ${!ticket.isRedeemed && !ticket.isListed && !ticket.isRefunded && resaleCount < 2 ? `
              <button class="btn btn-primary btn-block btn-sm" onclick="openResaleModal(${ticket.ticketId})">
                <i class="fa-solid fa-tag"></i> Resell
              </button>
            ` : ''}

            ${ticket.isListed ? `
              <button class="btn btn-outline btn-block btn-sm" onclick="cancelResale(${ticket.ticketId})">Cancel</button>
            ` : ''}
          `}
        </div>
      </div>
    `;

    container.appendChild(stub);
  });
}


async function claimRefund(ticketId) {
  if (isWeb3Live && contract) {
    try {
      const tx = await contract.claimRefund(ticketId);
      showToast("Submitting refund claim...", "info");
      await tx.wait();
      await syncFromBlockchain();
      showToast(`Refund claimed for Ticket #${ticketId}!`, "success");
      return;
    } catch (err) {
      showToast("Refund failed: " + (err.reason || err.shortMessage || err.message), "error");
      return;
    }
  }

  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (ticket) {
    ticket.isRefunded = true;
    ticket.isListed = false;
  }
  renderMyTickets();
  showToast(`Simulated refund claimed for Ticket #${ticketId}!`, "success");
}

function openResaleModal(ticketId) {
  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (!ticket) return;
  const event = simulatedEvents.find(e => e.id === ticket.eventId);
  currentSelectedTicketForResale = { ticket, event };

  const maxAllowed = (event.priceETH * (1 + (event.maxResaleMarkupPercent || 10) / 100)).toFixed(4);
  document.getElementById("resaleModalSummary").innerHTML = `
    <h4>${event.name} - Ticket #${ticket.ticketId}</h4>
    <p class="modal-summary-meta">Face Value: ${event.priceETH} ETH • Cap: +${event.maxResaleMarkupPercent}%</p>
  `;
  document.getElementById("resaleMaxCapText").innerText = `${maxAllowed} ETH`;
  document.getElementById("resalePriceInput").value = maxAllowed;
  updateResalePreview();
  openModal("resaleModal");
}

function updateResalePreview() {
  if (!currentSelectedTicketForResale) return;
  const { event } = currentSelectedTicketForResale;
  const price = parseFloat(document.getElementById("resalePriceInput").value);
  const maxAllowed = event.priceETH * (1 + (event.maxResaleMarkupPercent || 10) / 100);
  const royaltyEl = document.getElementById("resaleRoyaltyAmt");
  const sellerEl = document.getElementById("resaleSellerAmt");
  const statusEl = document.getElementById("resaleCapStatusBadge");
  if (!royaltyEl || !sellerEl || !statusEl) return;

  if (isNaN(price) || price <= 0) {
    royaltyEl.innerText = "0.000 ETH";
    sellerEl.innerText = "0.000 ETH";
    statusEl.innerText = "Invalid Price";
    statusEl.className = "qr-status-used";
    return;
  }

  const royalty = price * 0.05;
  const sellerNet = price - royalty;
  royaltyEl.innerText = `${royalty.toFixed(4)} ETH`;
  sellerEl.innerText = `${sellerNet.toFixed(4)} ETH`;

  if (price > maxAllowed + 0.0001) {
    statusEl.innerText = "Exceeds Cap";
    statusEl.className = "qr-status-used";
  } else {
    statusEl.innerText = "Within Limit";
    statusEl.className = "qr-status-valid";
  }
}

async function executeListResale() {
  if (!currentSelectedTicketForResale || !currentUser) return;
  const { ticket, event } = currentSelectedTicketForResale;
  const priceStr = document.getElementById("resalePriceInput").value;
  const price = parseFloat(priceStr);
  const maxAllowed = event.priceETH * (1 + (event.maxResaleMarkupPercent || 10) / 100);

  if (isNaN(price) || price <= 0) {
    showToast("Please enter a valid price", "error");
    return;
  }

  if (price > maxAllowed + 0.0001) {
    showToast(`Anti-scalp violation: Price cannot exceed ${maxAllowed.toFixed(4)} ETH`, "error");
    return;
  }

  closeModal("resaleModal");

  if (isWeb3Live && contract) {
    try {
      const priceWei = ethers.parseEther(priceStr.toString());
      const tx = await contract.listTicketForResale(ticket.ticketId, priceWei);
      showToast("Listing ticket on-chain...", "info");
      await tx.wait();
      await syncFromBlockchain();
      showToast(`Ticket #${ticket.ticketId} listed on blockchain marketplace!`, "success");
      switchFanTab("marketplace");
      return;
    } catch (err) {
      showToast("Resale listing failed: " + (err.reason || err.shortMessage || err.message), "error");
      return;
    }
  }

  ticket.isListed = true;
  ticket.resalePrice = price;

  simulatedResales.push({
    ticketId: ticket.ticketId,
    eventId: event.id,
    seatNumber: ticket.seatNumber,
    tier: ticket.tier,
    price: price,
    seller: currentUser.walletAddress,
    originalPrice: event.priceETH
  });

  renderMyTickets();
  renderResaleMarket();
  showToast(`Ticket #${ticket.ticketId} listed on marketplace!`, "success");
  switchFanTab("marketplace");
}

async function cancelResale(ticketId) {
  if (isWeb3Live && contract) {
    try {
      const tx = await contract.cancelResaleListing(ticketId);
      showToast("Cancelling listing on-chain...", "info");
      await tx.wait();
      await syncFromBlockchain();
      showToast(`Resale listing #${ticketId} cancelled`, "info");
      return;
    } catch (err) {
      showToast("Cancel failed: " + (err.reason || err.shortMessage || err.message), "error");
      return;
    }
  }

  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (ticket) {
    ticket.isListed = false;
    ticket.resalePrice = 0;
  }
  simulatedResales = simulatedResales.filter(r => r.ticketId !== ticketId);
  renderMyTickets();
  renderResaleMarket();
  showToast(`Resale listing cancelled`, "info");
}

function renderResaleMarket() {
  const container = document.getElementById("resaleGrid");
  const noPrompt = document.getElementById("noResalePrompt");
  const badge = document.getElementById("resaleBadge");
  if (!container) return;

  container.innerHTML = "";
  badge.innerText = simulatedResales.length;
  badge.classList.toggle("hidden", simulatedResales.length === 0);

  if (simulatedResales.length === 0) {
    noPrompt.classList.remove("hidden");
    return;
  }
  noPrompt.classList.add("hidden");

  simulatedResales.forEach(resale => {
    const event = simulatedEvents.find(e => e.id === resale.eventId) || {
      name: "Concert Event",
      venue: "Venue"
    };
    const markupPercent = resale.originalPrice > 0
      ? Math.round(((resale.price - resale.originalPrice) / resale.originalPrice) * 100)
      : 0;

    const card = document.createElement("div");
    card.className = "resale-card";
    card.innerHTML = `
      <div class="resale-card-header">
        <div>
          <span class="resale-card-tag">VERIFIED RESALE</span>
          <h3 class="resale-card-title">${event.name}</h3>
        </div>
        <span class="badge-status resale-price-pill">
          ${resale.price} ETH
        </span>
      </div>
      <p class="resale-card-venue"><i class="fa-solid fa-location-dot"></i> ${event.venue}</p>
      <div class="resale-details-box">
        <div class="resale-detail-row">
          <span class="detail-label">Tier / Seat</span><strong>${resale.tier} • #${resale.seatNumber}</strong>
        </div>
        <div class="resale-detail-row">
          <span class="detail-label">Markup</span><span class="detail-positive">+${markupPercent}% (Capped by organizer)</span>
        </div>
      </div>
      <button class="btn btn-primary btn-block btn-sm" onclick="buyResale(${resale.ticketId})">
        <i class="fa-solid fa-cart-shopping"></i> Buy Resale (${resale.price} ETH)
      </button>
    `;
    container.appendChild(card);
  });
}

async function buyResale(ticketId) {
  const listing = simulatedResales.find(
    r => Number(r.ticketId) === Number(ticketId)
  );

  if (!listing) {
    showToast("Resale listing not found.", "error");
    return;
  }

  if (!currentUser) {
    showToast("Please log in before purchasing.", "error");
    return;
  }

  // Blockchain Mode
  if (isWeb3Live && contract) {
    try {
      const priceWei = ethers.parseEther(listing.price.toString());

      const tx = await contract.buyResaleTicket(
        ticketId,
        { value: priceWei }
      );

      showToast("Purchasing resale ticket on-chain...", "info");

      await tx.wait();
      await syncFromBlockchain();

      showToast(
        "Resale pass purchased! 5% royalty sent to organizer.",
        "success"
      );

      switchFanTab("tickets");
      return;

    } catch (err) {
      showToast(
        "Resale purchase failed: " +
        (err.reason || err.shortMessage || err.message),
        "error"
      );
      return;
    }
  }

  // Browser Simulation Mode
  const ticket = simulatedTickets.find(
    t => Number(t.ticketId) === Number(ticketId)
  );

  if (!ticket) {
    showToast("Ticket not found.", "error");
    return;
  }

  ticket.resaleCount = Number(ticket.resaleCount || 0);

  // Track all wallets that have previously owned this ticket
 ticket.previousOwners = ticket.previousOwners || [ticket.owner];

// Prevent a previous owner from buying the ticket again
 const buyerWallet = currentUser.walletAddress.toLowerCase();

 if (
  ticket.previousOwners.some(
    owner => owner.toLowerCase() === buyerWallet
  )
 ) {
  showToast(
    "Previous ticket owners cannot buy this ticket again.",
    "error"
  );
  return;
 }

  if (ticket.resaleCount >= 2) {
    showToast(
      "Maximum resale limit reached for this ticket.",
      "error"
    );
    return;
  }

  if (
    listing.seller &&
    listing.seller.toLowerCase() === currentUser.walletAddress.toLowerCase()
  ) {
    showToast("You cannot purchase your own resale listing.", "error");
    return;
  }

  // Complete the simulated transfer
  ticket.resaleCount++;
  ticket.owner = currentUser.walletAddress;
  ticket.previousOwners.push(currentUser.walletAddress);
  ticket.isListed = false;
  ticket.resalePrice = 0;

  simulatedResales = simulatedResales.filter(
    r => Number(r.ticketId) !== Number(ticketId)
  );

  renderMyTickets();
  renderResaleMarket();

  showToast(
    `Resale pass purchased! Resale ${ticket.resaleCount}/2 completed. (Simulation only)`,
    "success"
  );

  switchFanTab("tickets");
}

// -------------------------------------------------------------
// DYNAMIC QR GATE PASS LOGIC
// -------------------------------------------------------------

async function openDynamicQrModal(ticketId) {
  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (!ticket || !currentUser) return;

  if (ticket.owner.toLowerCase() !== currentUser.walletAddress.toLowerCase()) {
    showToast("Only the current ticket owner can generate its QR pass.", "error");
    return;
  }
  if (ticket.isRedeemed || ticket.isRefunded) {
    showToast("This ticket is no longer valid for entry.", "error");
    return;
  }

  activeQrTicket = ticket;

  const event = simulatedEvents.find(e => e.id === ticket.eventId) || { name: "Concert Event" };
  document.getElementById("qrConcertName").innerText = event.name;
  document.getElementById("qrTicketId").innerText = `#${ticket.ticketId}`;
  document.getElementById("qrTier").innerText = ticket.tier;

  const statusBadge = document.getElementById("qrStatus");
  statusBadge.innerText = "SIGNED PASS REQUIRED";
  statusBadge.classList.remove("qr-status-used");
  statusBadge.classList.add("qr-status-valid");

  await refreshQrPass();
  if (document.getElementById("qrPayloadText").value) openModal("qrModal");
}

function buildGatePassMessage(payload) {
  return [
    "BlockTicket: Gate Pass",
    `Ticket ID: ${payload.ticketId}`,
    `Event ID: ${payload.eventId}`,
    `Owner: ${payload.owner}`,
    `Timestamp: ${payload.timestamp}`,
    `Chain ID: ${payload.chainId}`,
    `Contract: ${payload.contractAddress}`
  ].join("\n");
}

async function refreshQrPass() {
  if (!activeQrTicket || !currentUser || !currentUser.signer) {
    showToast("A ticket-owner signing wallet is required to generate a QR pass.", "error");
    return;
  }

  const owner = activeQrTicket.owner;
  if (owner.toLowerCase() !== currentUser.walletAddress.toLowerCase()) {
    showToast("Connected wallet is not the current ticket owner.", "error");
    return;
  }

  let chainId = 0;
  let signedContractAddress = "SIMULATION";

  try {
    if (isWeb3Live && provider && contractAddress) {
      const network = await provider.getNetwork();
      chainId = Number(network.chainId);
      signedContractAddress = ethers.getAddress(contractAddress);
    }

    const payload = {
      ticketId: Number(activeQrTicket.ticketId),
      eventId: Number(activeQrTicket.eventId),
      timestamp: Math.floor(Date.now() / 1000),
      owner: ethers.getAddress(owner),
      chainId,
      contractAddress: signedContractAddress
    };

    const signature = await currentUser.signer.signMessage(buildGatePassMessage(payload));
    if (!signature || !ethers.isHexString(signature, 65)) {
      throw new Error("Wallet returned an invalid signature.");
    }
    payload.signature = signature;

    const payloadJson = JSON.stringify(payload);
    document.getElementById("qrPayloadText").value = payloadJson;

    const qrContainer = document.getElementById("modalQrCode");
    qrContainer.innerHTML = "";

    if (typeof QRCode !== "undefined") {
      new QRCode(qrContainer, {
        text: payloadJson,
        width: 170,
        height: 170,
        colorDark: "#191A23",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.M
      });
    }

    let secondsLeft = 60;
    clearInterval(qrTimer);
    const countdownEl = document.getElementById("qrCountdown");
    countdownEl.innerText = `${secondsLeft}s`;
    countdownEl.classList.remove("qr-countdown-expired");
    countdownEl.classList.add("qr-countdown-active");

    qrTimer = setInterval(() => {
      secondsLeft--;
      countdownEl.innerText = `${secondsLeft}s`;
      if (secondsLeft <= 0) {
        clearInterval(qrTimer);
        countdownEl.innerText = "Expired";
        countdownEl.classList.remove("qr-countdown-active");
        countdownEl.classList.add("qr-countdown-expired");
      }
    }, 1000);
  } catch (err) {
    document.getElementById("qrPayloadText").value = "";
    document.getElementById("modalQrCode").innerHTML = "";
    showToast("Could not create a signed QR pass: " + (err.message || err), "error");
  }
}

function copyQrPayload() {
  const payload = document.getElementById("qrPayloadText").value;
  if (!payload) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(payload).then(() => {
      showToast("Signed QR payload copied! Present it at the gate within 60 seconds.", "success");
    }).catch(() => showToast("Could not copy QR payload.", "error"));
  } else {
    document.getElementById("qrPayloadText").select();
    document.execCommand("copy");
    showToast("Signed QR payload copied!", "success");
  }
}


// -------------------------------------------------------------
// ORGANIZER PORTAL: GATE SCANNER & ESCROW MANAGEMENT
// -------------------------------------------------------------


async function handleScanTicket() {
  const input = document.getElementById("scanTicketInput").value.trim();
  const resultPanel = document.getElementById("gateValidationResult");
  resultPanel.classList.remove("hidden", "success", "error");

  const deny = (heading, detail) => {
    resultPanel.classList.add("error");
    resultPanel.innerHTML = `<strong>${heading}</strong><p>${detail}</p>`;
  };

  if (!input) {
    deny("INVALID PASS INPUT", "Scan or paste the complete signed QR JSON payload.");
    return;
  }

  if (!input.startsWith("{")) {
    deny("DENIED: SIGNED QR REQUIRED", "A ticket ID alone does not prove ownership. Scan the signed QR pass.");
    return;
  }

  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    deny("INVALID QR PAYLOAD", "The QR data is not valid JSON.");
    return;
  }

  const ticketId = Number(payload?.ticketId);
  const eventId = Number(payload?.eventId);
  const timestamp = Number(payload?.timestamp);
  const signature = payload?.signature;
  const signedOwner = payload?.owner;
  const signedChainId = Number(payload?.chainId);
  const signedContractAddress = payload?.contractAddress;

  if (
    !Number.isSafeInteger(ticketId) || ticketId <= 0 ||
    !Number.isSafeInteger(eventId) || eventId <= 0 ||
    !Number.isSafeInteger(timestamp) ||
    !Number.isSafeInteger(signedChainId) ||
    typeof signature !== "string" || !ethers.isHexString(signature, 65) ||
    typeof signedOwner !== "string" || !ethers.isAddress(signedOwner) ||
    typeof signedContractAddress !== "string" || !signedContractAddress
  ) {
    deny("INVALID QR PAYLOAD", "Required ticket details or cryptographic signature are missing or malformed.");
    return;
  }

  const ageSeconds = Math.floor(Date.now() / 1000) - timestamp;

  if (ageSeconds > 60 || ageSeconds < -10) {
    deny("DENIED: EXPIRED QR CODE", "This signed QR pass has expired. Ask the ticket owner to refresh it.");
    return;
  }

  let ticket = null;
  let currentOwner;
  let currentEventId;
  let alreadyRedeemed;
  let refunded;

  if (isWeb3Live && contract && provider) {
    try {
      const [chain, onChainTicket, onChainRefunded] = await Promise.all([
        provider.getNetwork(),
        contract.getTicket(ticketId),
        contract.ticketRefunded(ticketId)
      ]);

      if (
        Number(chain.chainId) !== signedChainId ||
        ethers.getAddress(contractAddress) !== ethers.getAddress(signedContractAddress)
      ) {
        deny("DENIED: WRONG NETWORK OR CONTRACT", "This QR pass was signed for a different blockchain network or ticket contract.");
        return;
      }

      currentEventId = Number(onChainTicket[1]);
      alreadyRedeemed = Boolean(onChainTicket[4]);
      currentOwner = onChainTicket[5];
      refunded = Boolean(onChainRefunded);

    } catch (err) {
      deny("TICKET LOOKUP FAILED", "Could not verify the ticket against the blockchain.");
      return;
    }
  } else {
    if (signedChainId !== 0 || signedContractAddress !== "SIMULATION") {
      deny("DENIED: WRONG ENVIRONMENT", "This QR pass was not issued for the current simulation environment.");
      return;
    }

    ticket = simulatedTickets.find(
      t => Number(t.ticketId) === ticketId
    );

    if (!ticket) {
      deny(`INVALID PASS #${ticketId}`, "No matching ticket record was found.");
      return;
    }

    currentOwner = ticket.owner;
    currentEventId = Number(ticket.eventId);
    alreadyRedeemed = Boolean(ticket.isRedeemed);
    refunded = Boolean(ticket.isRefunded);
  }

  if (currentEventId !== eventId) {
    deny("DENIED: EVENT MISMATCH", "The signed QR event does not match the ticket record.");
    return;
  }

  if (alreadyRedeemed) {
    deny("DENIED: TICKET ALREADY REDEEMED", `Ticket #${ticketId} has already been used.`);
    return;
  }

  if (refunded) {
    deny("DENIED: TICKET REFUNDED", "A refunded ticket cannot be used for entry.");
    return;
  }

  try {
    if (ethers.getAddress(signedOwner) !== ethers.getAddress(currentOwner)) {
      deny("DENIED: OWNER MISMATCH", "The QR pass was not signed by the ticket's current owner.");
      return;
    }

    const message = buildGatePassMessage({
      ticketId,
      eventId,
      owner: ethers.getAddress(signedOwner),
      timestamp,
      chainId: signedChainId,
      contractAddress: signedContractAddress
    });

    const recovered = ethers.verifyMessage(message, signature);

    if (ethers.getAddress(recovered) !== ethers.getAddress(currentOwner)) {
      deny("DENIED: INVALID SIGNATURE", "The cryptographic signature does not match the current ticket owner.");
      return;
    }
  } catch (err) {
    deny("DENIED: INVALID SIGNATURE", "The QR signature could not be verified.");
    return;
  }

  if (isWeb3Live && contract) {
    try {
      const tx = await contract.redeemTicket(ticketId);
      showToast("Recording check-in on-chain...", "info");
      await tx.wait();
      await syncFromBlockchain();

      resultPanel.classList.add("success");
      resultPanel.innerHTML = `<strong>ACCESS GRANTED (ON-CHAIN VERIFIED)</strong><p>Ticket #${ticketId} signature verified and ticket redeemed on blockchain.</p>`;

      showToast(`Ticket #${ticketId} admitted on-chain!`, "success");
      return;
    } catch (err) {
      deny("ON-CHAIN CHECK-IN FAILED", err.reason || err.shortMessage || err.message || "The contract rejected redemption.");
      return;
    }
  }

  ticket.isRedeemed = true;

  resultPanel.classList.add("success");
  resultPanel.innerHTML = `<strong>ACCESS GRANTED (SIMULATION)</strong><p>Ticket #${ticketId} signature verified. Local demo status updated to REDEEMED.</p>`;

  renderMyTickets();
  showToast(`Ticket #${ticketId} admitted in simulation mode.`, "success");
}


function renderOrgKpis() {
  const container = document.getElementById("orgKpiGrid");
  if (!container) return;

  const totalEvents = simulatedEvents.length;
  const totalSold = simulatedEvents.reduce((sum, ev) => sum + (ev.sold || 0), 0);
  const lockedEscrow = simulatedEvents
    .filter(ev => !ev.escrowWithdrawn && ev.status !== "Cancelled")
    .reduce((sum, ev) => sum + (ev.escrowBalanceETH || 0), 0);
  const releasedEscrow = simulatedEvents
    .filter(ev => ev.escrowWithdrawn)
    .reduce((sum, ev) => sum + (ev.escrowBalanceETH || 0), 0);

  container.innerHTML = `
    <div class="kpi-card kpi-grey">
      <span class="kpi-label">Concerts</span>
      <strong class="kpi-value">${totalEvents}</strong>
      <small class="kpi-sub">Active &amp; settled</small>
    </div>
    <div class="kpi-card kpi-lime">
      <span class="kpi-label">Passes Issued</span>
      <strong class="kpi-value">${totalSold}</strong>
      <small class="kpi-sub">Verified gate passes</small>
    </div>
    <div class="kpi-card kpi-dark">
      <span class="kpi-label">Locked Escrow</span>
      <strong class="kpi-value">${lockedEscrow.toFixed(2)} ETH</strong>
      <small class="kpi-sub">Held until completion</small>
    </div>
    <div class="kpi-card kpi-grey">
      <span class="kpi-label">Released Payouts</span>
      <strong class="kpi-value">${releasedEscrow.toFixed(2)} ETH</strong>
      <small class="kpi-sub">Settled to organizers</small>
    </div>
  `;
}

function renderOrgEvents() {
  renderOrgKpis();
  const container = document.getElementById("orgEventsGrid");
  if (!container) return;
  container.innerHTML = "";

  simulatedEvents.forEach(event => {
    const isCompleted = event.status === "Completed";
    const isCancelled = event.status === "Cancelled";
    const canWithdraw = isCompleted && !event.escrowWithdrawn && (event.escrowBalanceETH || 0) > 0;

    const card = document.createElement("div");
    card.className = "event-card";
    card.innerHTML = `
      <div class="event-image-box">
        <img src="${event.imageURI}" alt="${event.name}" class="event-image">
        <span class="event-badge-tag">${event.status}</span>
        <span class="event-price-tag">${event.priceETH} ETH</span>
      </div>
      <div class="event-card-body">
        <h3 class="event-title">${event.name}</h3>
        <p class="meta-row"><i class="fa-solid fa-location-dot"></i><span>${event.venue}</span></p>
        <p class="meta-row"><i class="fa-solid fa-calendar-days"></i><span>${event.date}</span></p>

        <div class="org-escrow-box">
          <div class="org-escrow-row">
            <span>Escrow Balance:</span>
            <strong class="escrow-amount">${event.escrowBalanceETH || 0} ETH</strong>
          </div>
          <div class="org-escrow-row">
            <span>Tickets Sold:</span>
            <span>${event.sold} / ${event.capacity}</span>
          </div>
        </div>

        <div class="org-card-actions">
          <button class="btn btn-primary btn-sm btn-block card-action-btn" ${(isCompleted && !canWithdraw) || isCancelled ? 'disabled' : ''} onclick="handleCompleteEvent(${event.id})">
            ${canWithdraw ? '<i class="fa-solid fa-vault"></i> Withdraw Escrow' : isCompleted ? 'Escrow Released' : '<i class="fa-solid fa-check"></i> Complete & Payout'}
          </button>
          <button class="btn btn-outline btn-sm btn-block card-secondary-btn" ${isCompleted || isCancelled ? 'disabled' : ''} onclick="handleCancelEvent(${event.id})">
            ${isCancelled ? 'Cancelled' : 'Cancel Event'}
          </button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}



async function handleCancelEvent(eventId) {
  const event = simulatedEvents.find(
    e => Number(e.id) === Number(eventId)
  );

  if (!event) {
    showToast("Event not found.", "error");
    return;
  }

  if (event.status !== "Active") {
    showToast("Only active events can be cancelled.", "error");
    return;
  }

  // Local Hardhat blockchain mode
  if (isWeb3Live && contract) {
    try {
      showToast("Cancelling event on blockchain...", "info");

      const tx = await contract.cancelEvent(eventId);
      await tx.wait();

      await syncFromBlockchain();

      showToast(
        "Event cancelled successfully. Fans can claim refunds.",
        "success"
      );

      return;
    } catch (err) {
      console.error("Event cancellation failed:", err);

      showToast(
        "Cancellation failed: " +
        (err.reason || err.shortMessage || err.message),
        "error"
      );

      return;
    }
  }

  // Browser Simulation Mode
  event.status = "Cancelled";

  showToast(
    "Event cancelled successfully. Refunds are available in demo mode.",
    "success"
  );

  renderEvents();
  renderMyTickets();
  renderResaleMarket();
  renderOrgEvents();
}



async function handleCompleteEvent(eventId) {
  // Do not allow simulated completion
  if (!isWeb3Live || !contract) {
    showToast(
      "Local Hardhat blockchain is not connected. Connect the local chain before completing an event.",
      "error"
    );
    return;
  }

  try {
    // Get the latest event directly from the blockchain
    const chainEvent = await contract.fetchEvent(eventId);

    // Only active events can be completed
    if (Number(chainEvent.status) !== 0) {
      showToast("Only active events can be completed.", "error");
      await syncFromBlockchain();
      return;
    }

    // Check the actual end timestamp stored on-chain
    const endTimestampMs =
      Number(chainEvent.eventEndTimestamp) * 1000;

    if (
      !Number.isFinite(endTimestampMs) ||
      endTimestampMs <= 0 ||
      Date.now() < endTimestampMs
    ) {
      showToast(
        "Event cannot be completed before its scheduled end time.",
        "error"
      );
      return;
    }

    showToast("Marking event complete on blockchain...", "info");

    // The smart contract independently checks the end time
    const tx = await contract.completeEvent(eventId);
    await tx.wait();

    // Fetch updated event information
    const updatedEvent = await contract.fetchEvent(eventId);

    // Withdraw escrow only after successful completion
    if (updatedEvent.escrowBalance > 0n) {
      showToast("Withdrawing escrow balance...", "info");

      const withdrawTx = await contract.withdrawEscrow(eventId);
      await withdrawTx.wait();
    }

    await syncFromBlockchain();

    showToast(
      "Event completed successfully. Blockchain status updated.",
      "success"
    );

  } catch (err) {
    await syncFromBlockchain();

    showToast(
      "Event completion failed: " +
      (err.reason || err.shortMessage || err.message),
      "error"
    );
  }
}



async function handleCreateEvent(e) {
  e.preventDefault();

  const name = document.getElementById("eventName").value.trim();
  const venue = document.getElementById("eventVenue").value.trim();
  const dateVal = document.getElementById("eventDate").value;
  const endDateVal = document.getElementById("eventEndDate").value;
  const priceStr = document.getElementById("eventPrice").value;
  const price = parseFloat(priceStr);
  const capacity = parseInt(document.getElementById("eventCapacity").value);
  const maxPerWallet = parseInt(
    document.getElementById("eventMaxPerWallet").value
  );
  const markup = parseInt(
    document.getElementById("eventResaleMarkup").value
  );

  // Cover image is optional
  const banner = document.getElementById("eventBanner").value.trim() || "";

  // Validate required fields
  if (!name || !venue || !dateVal || !endDateVal) {
    showToast("Please fill in all required event details.", "error");
    return;
  }

  if (
    !Number.isFinite(price) || price <= 0 ||
    !Number.isInteger(capacity) || capacity <= 0 ||
    !Number.isInteger(maxPerWallet) ||
    maxPerWallet <= 0 ||
    maxPerWallet > capacity ||
    !Number.isInteger(markup) || markup < 0
  ) {
    showToast("Please enter valid price, capacity, ticket limit and resale markup.", "error");
    return;
  }

  const startDate = new Date(dateVal);
  const endDate = new Date(endDateVal);

  if (
    !Number.isFinite(startDate.getTime()) ||
    !Number.isFinite(endDate.getTime())
  ) {
    showToast("Please enter valid event dates and times.", "error");
    return;
  }

  // Event must start in the future
  if (startDate.getTime() <= Date.now()) {
    showToast("Event start time must be in the future.", "error");
    return;
  }

  // Event must start and end on the same calendar date
  if (startDate.toDateString() !== endDate.toDateString()) {
    showToast("Event must start and end on the same date.", "error");
    return;
  }

  // End time must be later than start time
  if (endDate.getTime() <= startDate.getTime()) {
    showToast("Event end time must be later than start time.", "error");
    return;
  }

  const eventTs = Math.floor(startDate.getTime() / 1000);
  const eventEndTs = Math.floor(endDate.getTime() / 1000);

  // Blockchain mode
  if (isWeb3Live && contract) {
    try {
      showToast("Creating event on blockchain...", "info");

      const tx = await contract.createEvent({
        name,
        venue,
        imageURI: banner,
        eventTimestamp: eventTs,
        eventEndTimestamp: eventEndTs,
        ticketPrice: ethers.parseEther(priceStr),
        totalCapacity: capacity,
        maxPerWallet: maxPerWallet,
        maxResaleMarkupPercent: markup
      });

      await tx.wait();
      await syncFromBlockchain();

      showToast("Event created successfully!", "success");

      document.getElementById("createEventForm").reset();
      return;

    } catch (err) {
      console.error("Event creation failed:", err);

      showToast(
        "Event creation failed: " +
        (err.reason || err.shortMessage || err.message),
        "error"
      );
      return;
    }
  }

  // Browser simulation mode
  const newId = simulatedEvents.length > 0
    ? Math.max(...simulatedEvents.map(ev => Number(ev.id) || 0)) + 1
    : 1;

  const newEvent = {
    id: newId,
    name,
    venue,
    category: inferEventCategory(name),
    imageURI: banner,
    date: startDate.toLocaleDateString(),
    timestamp: startDate.getTime(),
    eventEndTimestamp: endDate.getTime(),
    endDate: endDate.toLocaleString(),
    priceETH: price,
    capacity: capacity,
    sold: 0,
    maxPerWallet: maxPerWallet,
    maxResaleMarkupPercent: markup,
    status: "Active",
    escrowBalanceETH: 0,
    escrowWithdrawn: false
  };

  simulatedEvents.push(newEvent);

  showToast("Event created successfully in demo mode!", "success");

  document.getElementById("createEventForm").reset();

  renderEvents();
  renderOrgEvents();
}


function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
  if (id === "qrModal") {
    clearInterval(qrTimer);
  }
}
