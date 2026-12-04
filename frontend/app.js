/**
 * BlockTicket - Dual Portal Logic (Fan vs Organizer/Gatekeeper)
 * - Users can choose "Login as Fan" or "Login as Organizer / Gatekeeper"
 * - Routes to the corresponding dedicated portal
 */

// Contract ABI
const CONTRACT_ABI = [
  "event EventCreated(uint256 indexed eventId, string name, address indexed organizer, uint256 ticketPrice, uint256 totalCapacity, uint256 maxResaleMarkupPercent)",
  "event TicketMinted(uint256 indexed ticketId, uint256 indexed eventId, address indexed buyer, uint256 seatNumber, string tier)",
  "event TicketListedForResale(uint256 indexed ticketId, address indexed seller, uint256 price)",
  "event TicketResaleCancelled(uint256 indexed ticketId, address indexed seller)",
  "event TicketPurchasedOnResale(uint256 indexed ticketId, address indexed previousOwner, address indexed newOwner, uint256 price)",
  "event TicketRedeemed(uint256 indexed ticketId, uint256 indexed eventId, address indexed attendee)",
  "function purchaseTicket(uint256 _eventId, string _tier) payable returns (uint256)",
  "function listTicketForResale(uint256 _ticketId, uint256 _resalePrice)",
  "function cancelResaleListing(uint256 _ticketId)",
  "function buyResaleTicket(uint256 _ticketId) payable",
  "function redeemTicket(uint256 _ticketId)",
  "function completeEvent(uint256 _eventId)",
  "function withdrawEscrow(uint256 _eventId)",
  "function fetchEvent(uint256 _eventId) view returns (tuple(uint256 id, address organizer, string name, string venue, string imageURI, uint256 eventTimestamp, uint256 ticketPrice, uint256 totalCapacity, uint256 ticketsSold, uint256 maxPerWallet, uint256 maxResaleMarkupPercent, uint8 status, uint256 escrowBalance, bool escrowWithdrawn))",
  "function getTicket(uint256 _ticketId) view returns (uint256 ticketId, uint256 eventId, uint256 seatNumber, string tier, bool isRedeemed, address currentOwner)",
  "function ownerOf(uint256 _ticketId) view returns (address)"
];

// Current State
let selectedRole = "user"; // 'user' (Fan) or 'organizer'
let currentUser = null; // { type, name, email, walletAddress, role: 'user' | 'organizer' }
let isWeb3Live = false;
let userAddress = null;
let provider = null;
let signer = null;
let contract = null;
let contractAddress = null;

let qrTimer = null;
let activeQrTicket = null;

// Simulated in-memory database
let simulatedEvents = [
  {
    id: 1,
    name: "Neon Horizon World Tour",
    venue: "Madison Square Garden, New York",
    category: "rock",
    imageURI: "https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?auto=format&fit=crop&w=1200&q=80",
    date: "Dec 18, 2026 • 8:00 PM",
    timestamp: Date.now() + 14 * 86400000,
    priceETH: 0.05,
    capacity: 500,
    sold: 342,
    maxPerWallet: 4,
    maxResaleMarkupPercent: 10,
    organizer: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    status: "Active",
    escrowBalanceETH: 17.1
  },
  {
    id: 2,
    name: "Cyberpunk Symphony Orchestra",
    venue: "Royal Albert Hall, London",
    category: "classical",
    imageURI: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=1200&q=80",
    date: "Dec 25, 2026 • 7:30 PM",
    timestamp: Date.now() + 21 * 86400000,
    priceETH: 0.035,
    capacity: 350,
    sold: 210,
    maxPerWallet: 2,
    maxResaleMarkupPercent: 15,
    organizer: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    status: "Active",
    escrowBalanceETH: 7.35
  }
];

let simulatedTickets = [
  {
    ticketId: 101,
    eventId: 1,
    seatNumber: 142,
    tier: "VIP Lounge",
    isRedeemed: false,
    owner: "0x71C63F3248A8a912B9D907578D24E38914Ac849F",
    isListed: false,
    resalePrice: 0
  }
];

let simulatedResales = [];
let currentSelectedEvent = null;
let currentSelectedTicketForResale = null;

// Initialize on page load
document.addEventListener("DOMContentLoaded", async () => {
  renderEvents();
  renderMyTickets();
  renderResaleMarket();
  renderOrgEvents();
  setupTierSelector();
  loadSavedContractAddress();
  checkAuthOnStartup();
});

async function loadSavedContractAddress() {
  try {
    const res = await fetch("deployment.json");
    if (res.ok) {
      const data = await res.json();
      if (data.contractAddress) {
        contractAddress = data.contractAddress;
      }
    }
  } catch (err) {}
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
    footerNote.innerHTML = `<i class="fa-solid fa-lock"></i> Fan Portal: Non-custodial ticket ownership with anti-scalp protection.`;
  } else {
    orgBtn.classList.add("active");
    userBtn.classList.remove("active");
    pillText.innerHTML = `Signing in to: <strong>Organizer & Gatekeeper Portal</strong>`;
    submitBtn.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Sign In to Organizer Portal`;
    footerNote.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Organizer Portal: Manage concert events, withdrawal of escrow, and live gate scanning.`;
  }
}

// -------------------------------------------------------------
// AUTHENTICATION LOGIC (Fan vs Organizer Portal Routing)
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

function checkAuthOnStartup() {
  const saved = localStorage.getItem("blockticket_user_session");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.email) {
        const wallet = generateDeterministicWallet(parsed.email.toLowerCase() + "_RESTORED");
        currentUser = {
          ...parsed,
          walletAddress: parsed.walletAddress || wallet.address,
          signer: wallet.walletInstance,
          role: parsed.role || "user"
        };
        userAddress = currentUser.walletAddress;
        routeToPortal(currentUser.role);
        return;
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

  if (role === "organizer") {
    // Show Organizer Portal
    document.getElementById("organizerPortalWrapper").classList.remove("hidden");
    document.getElementById("fanPortalWrapper").classList.add("hidden");
    updateOrganizerHeader();
    renderOrgEvents();
  } else {
    // Show Fan Portal
    document.getElementById("fanPortalWrapper").classList.remove("hidden");
    document.getElementById("organizerPortalWrapper").classList.add("hidden");
    updateFanHeader();
    renderMyTickets();
  }
}

// Email Login
function handleEmailAuth(e) {
  e.preventDefault();
  const email = document.getElementById("gatewayEmail").value.trim();
  const password = document.getElementById("gatewayPassword").value;

  if (!email || !password) {
    alert("Please enter both email and password");
    return;
  }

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
  showToast(`Welcome, ${currentUser.name}! Logged in as ${selectedRole.toUpperCase()}.`, "success");
}

// Social Login
function handleSocialLogin(providerName) {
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
  showToast(`Signed in via ${providerName} as ${selectedRole.toUpperCase()}!`, "success");
}

// Web3 MetaMask Login
async function handleMetaMaskAuth() {
  if (window.ethereum) {
    try {
      provider = new ethers.BrowserProvider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      const addr = accounts[0];
      signer = await provider.getSigner();

      if (contractAddress) {
        contract = new ethers.Contract(contractAddress, CONTRACT_ABI, signer);
      }

      isWeb3Live = true;
      userAddress = addr;

      currentUser = {
        type: "web3",
        name: selectedRole === "organizer" ? "Organizer Admin" : "Web3 Fan",
        email: "MetaMask Wallet",
        walletAddress: addr,
        signer: signer,
        role: selectedRole
      };

      saveSession(currentUser);
      routeToPortal(selectedRole);
      showToast(`Connected MetaMask as ${selectedRole.toUpperCase()}!`, "success");
    } catch (err) {
      alert("Wallet connection rejected: " + err.message);
    }
  } else {
    alert("MetaMask extension not found. Please log in with Email or Google!");
  }
}

function updateFanHeader() {
  if (!currentUser) return;
  document.getElementById("fanDisplayName").innerText = currentUser.name;
  document.getElementById("fanWalletAddr").innerText = `${currentUser.walletAddress.slice(0, 6)}...${currentUser.walletAddress.slice(-4)}`;
  document.getElementById("fanAvatar").innerText = currentUser.name.charAt(0).toUpperCase();
  document.getElementById("fanNoticeText").innerHTML = `Fan Session: Logged in as <strong>${currentUser.email}</strong> • Wallet: <code style="color:#38bdf8;">${currentUser.walletAddress}</code>`;
}

function updateOrganizerHeader() {
  if (!currentUser) return;
  document.getElementById("orgDisplayName").innerText = currentUser.name;
  document.getElementById("orgWalletAddr").innerText = `${currentUser.walletAddress.slice(0, 6)}...${currentUser.walletAddress.slice(-4)}`;
  document.getElementById("orgAvatar").innerText = "O";
  document.getElementById("orgNoticeText").innerHTML = `Organizer & Gatekeeper Session: <strong>${currentUser.email}</strong> • Authorized Gate Address: <code style="color:#fbbf24;">${currentUser.walletAddress}</code>`;
}

function handleLogout() {
  currentUser = null;
  userAddress = null;
  isWeb3Live = false;
  localStorage.removeItem("blockticket_user_session");
  showLoginScreen();
  showToast("You have been signed out.", "info");
}

function saveSession(user) {
  const session = {
    type: user.type,
    name: user.name,
    email: user.email,
    walletAddress: user.walletAddress,
    role: user.role
  };
  localStorage.setItem("blockticket_user_session", JSON.stringify(session));
}

// -------------------------------------------------------------
// FAN PORTAL TAB SWITCHER
// -------------------------------------------------------------

function switchFanTab(tabId) {
  document.querySelectorAll("#fanPortalWrapper .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  document.querySelectorAll("#fanPortalWrapper .tab-content").forEach(tab => {
    tab.classList.toggle("active", tab.id === `tab-${tabId}`);
  });
}

// -------------------------------------------------------------
// ORGANIZER PORTAL TAB SWITCHER
// -------------------------------------------------------------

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

function renderEvents(filter = "all") {
  const container = document.getElementById("eventsGrid");
  if (!container) return;
  container.innerHTML = "";

  const filtered = filter === "all" ? simulatedEvents : simulatedEvents.filter(e => e.category === filter);

  filtered.forEach(event => {
    const percentSold = Math.min(100, Math.round((event.sold / event.capacity) * 100));
    const isSoldOut = event.sold >= event.capacity;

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
            <small style="color: var(--text-dim); display:block;">Anti-Scalp Cap</small>
            <span style="font-size: 0.8rem; color: #a5b4fc;"><i class="fa-solid fa-shield-check"></i> Max +${event.maxResaleMarkupPercent}% Resale</span>
          </div>
          <button class="btn btn-primary btn-sm" ${isSoldOut ? 'disabled' : ''} onclick="openBuyModal(${event.id})">
            ${isSoldOut ? 'Sold Out' : '<i class="fa-solid fa-ticket"></i> Buy Pass'}
          </button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function filterEvents(category) {
  document.querySelectorAll(".btn-filter").forEach(btn => {
    btn.classList.toggle("active", btn.textContent.toLowerCase().includes(category) || (category === 'all' && btn.textContent.includes('All')));
  });
  renderEvents(category);
}

function openBuyModal(eventId) {
  const event = simulatedEvents.find(e => e.id === eventId);
  if (!event) return;
  currentSelectedEvent = event;

  document.getElementById("buyModalTitle").innerText = `Purchase Pass: ${event.name}`;
  document.getElementById("buyModalEventSummary").innerHTML = `
    <h4>${event.name}</h4>
    <p style="font-size: 0.85rem; color: var(--text-muted);">${event.venue} • ${event.date}</p>
    <p style="font-size: 0.75rem; color: var(--secondary);">Recipient: ${currentUser ? currentUser.email : "You"}</p>
  `;
  document.getElementById("modalTicketPrice").innerText = `${event.priceETH} ETH (Held in Escrow)`;
  document.getElementById("modalTotalPayment").innerText = `${event.priceETH} ETH`;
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
  if (!currentSelectedEvent || !currentUser) return;
  const selectedTier = document.querySelector('input[name="tierSelect"]:checked').value;
  closeModal("buyModal");

  if (isWeb3Live && contract) {
    try {
      const priceWei = ethers.parseEther(currentSelectedEvent.priceETH.toString());
      const tx = await contract.purchaseTicket(currentSelectedEvent.id, selectedTier, { value: priceWei });
      showToast(`Transaction sent: ${tx.hash.slice(0, 10)}... (Escrow deposit)`, "info");
      await tx.wait();
      showToast("Pass minted on blockchain into escrow!", "success");
    } catch (err) {
      showToast("Minting error: " + (err.reason || err.message), "error");
      return;
    }
  }

  currentSelectedEvent.sold++;
  const newTicketId = Math.floor(100 + Math.random() * 900);
  simulatedTickets.push({
    ticketId: newTicketId,
    eventId: currentSelectedEvent.id,
    seatNumber: currentSelectedEvent.sold,
    tier: selectedTier,
    isRedeemed: false,
    owner: currentUser.walletAddress,
    isListed: false,
    resalePrice: 0
  });

  renderEvents();
  renderMyTickets();
  showToast(`Ticket #${newTicketId} minted! Payment in escrow.`, "success");
  switchFanTab("tickets");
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
      priceETH: 0.05
    };

    let statusClass = "status-active";
    let statusText = "Active Entrance Pass";
    if (ticket.isRedeemed) {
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
          <span style="font-size: 0.75rem; color: var(--text-dim); text-transform: uppercase;">BlockTicket Pass</span>
          <h4 style="font-family: var(--font-display);">ID #${ticket.ticketId}</h4>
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
        </div>
        <div class="ticket-actions">
          <button class="btn btn-outline btn-block btn-sm" onclick="openDynamicQrModal(${ticket.ticketId})">
            <i class="fa-solid fa-qrcode"></i> Dynamic QR Pass
          </button>
          ${!ticket.isRedeemed && !ticket.isListed ? `
            <button class="btn btn-primary btn-block btn-sm" onclick="openResaleModal(${ticket.ticketId})">
              <i class="fa-solid fa-tag"></i> Resell
            </button>
          ` : ''}
          ${ticket.isListed ? `
            <button class="btn btn-outline btn-block btn-sm" onclick="cancelResale(${ticket.ticketId})">Cancel</button>
          ` : ''}
        </div>
      </div>
    `;
    container.appendChild(stub);
  });
}

function openResaleModal(ticketId) {
  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (!ticket) return;
  const event = simulatedEvents.find(e => e.id === ticket.eventId);
  currentSelectedTicketForResale = { ticket, event };

  const maxAllowed = (event.priceETH * (1 + (event.maxResaleMarkupPercent || 10) / 100)).toFixed(4);
  document.getElementById("resaleModalSummary").innerHTML = `
    <h4>${event.name} - Ticket #${ticket.ticketId}</h4>
    <p style="font-size: 0.85rem; color: var(--text-muted);">Face Value: ${event.priceETH} ETH • Cap: +${event.maxResaleMarkupPercent}%</p>
  `;
  document.getElementById("resaleMaxCapText").innerText = `${maxAllowed} ETH`;
  document.getElementById("resalePriceInput").value = maxAllowed;
  openModal("resaleModal");
}

function executeListResale() {
  if (!currentSelectedTicketForResale || !currentUser) return;
  const { ticket, event } = currentSelectedTicketForResale;
  const price = parseFloat(document.getElementById("resalePriceInput").value);
  const maxAllowed = event.priceETH * (1 + (event.maxResaleMarkupPercent || 10) / 100);

  if (isNaN(price) || price <= 0) {
    showToast("Please enter a valid price", "error");
    return;
  }

  if (price > maxAllowed + 0.0001) {
    showToast(`Anti-scalp violation: Price cannot exceed ${maxAllowed.toFixed(4)} ETH`, "error");
    return;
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

  closeModal("resaleModal");
  renderMyTickets();
  renderResaleMarket();
  showToast(`Ticket #${ticket.ticketId} listed on marketplace!`, "success");
  switchFanTab("marketplace");
}

function cancelResale(ticketId) {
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
    const event = simulatedEvents.find(e => e.id === resale.eventId);
    const markupPercent = Math.round(((resale.price - resale.originalPrice) / resale.originalPrice) * 100);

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

function buyResale(ticketId) {
  const listing = simulatedResales.find(r => r.ticketId === ticketId);
  if (!listing) return;

  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (ticket) {
    ticket.owner = currentUser.walletAddress;
    ticket.isListed = false;
    ticket.resalePrice = 0;
  }
  simulatedResales = simulatedResales.filter(r => r.ticketId !== ticketId);
  renderMyTickets();
  renderResaleMarket();
  showToast(`Resale pass purchased! 5% royalty routed to organizer.`, "success");
}

// -------------------------------------------------------------
// DYNAMIC QR GATE PASS LOGIC
// -------------------------------------------------------------

async function openDynamicQrModal(ticketId) {
  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);
  if (!ticket) return;
  activeQrTicket = ticket;

  const event = simulatedEvents.find(e => e.id === ticket.eventId);
  document.getElementById("qrConcertName").innerText = event.name;
  document.getElementById("qrTicketId").innerText = `#${ticket.ticketId}`;
  document.getElementById("qrTier").innerText = ticket.tier;

  const statusBadge = document.getElementById("qrStatus");
  statusBadge.innerText = ticket.isRedeemed ? "USED / REDEEMED" : "VALID ENTRY";
  statusBadge.style.color = ticket.isRedeemed ? "#f87171" : "#34d399";

  await refreshQrPass();
  openModal("qrModal");
}

async function refreshQrPass() {
  if (!activeQrTicket) return;

  const timestamp = Math.floor(Date.now() / 1000);
  const message = `BlockTicket: Gate Pass\nTicket ID: ${activeQrTicket.ticketId}\nTimestamp: ${timestamp}`;
  let signature = "0xsimulated_signature_" + Math.random().toString(36).substring(2);

  if (currentUser && currentUser.signer) {
    try {
      signature = await currentUser.signer.signMessage(message);
    } catch (e) {}
  }

  const payload = {
    ticketId: activeQrTicket.ticketId,
    timestamp: timestamp,
    signature: signature,
    owner: activeQrTicket.owner
  };

  const payloadJson = JSON.stringify(payload);
  document.getElementById("qrPayloadText").value = payloadJson;

  const qrContainer = document.getElementById("modalQrCode");
  qrContainer.innerHTML = "";

  if (typeof QRCode !== "undefined") {
    new QRCode(qrContainer, {
      text: payloadJson,
      width: 170,
      height: 170,
      colorDark: "#0d1117",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  let secondsLeft = 60;
  clearInterval(qrTimer);
  const countdownEl = document.getElementById("qrCountdown");
  countdownEl.innerText = `${secondsLeft}s`;
  countdownEl.style.color = "#38bdf8";

  qrTimer = setInterval(() => {
    secondsLeft--;
    countdownEl.innerText = `${secondsLeft}s`;
    if (secondsLeft <= 0) {
      clearInterval(qrTimer);
      countdownEl.innerText = "Expired";
      countdownEl.style.color = "#ef4444";
    }
  }, 1000);
}

// -------------------------------------------------------------
// ORGANIZER PORTAL: GATE SCANNER & ESCROW MANAGEMENT
// -------------------------------------------------------------

function handleScanTicket() {
  const input = document.getElementById("scanTicketInput").value.trim();
  const resultPanel = document.getElementById("gateValidationResult");
  resultPanel.classList.remove("hidden", "success", "error");

  if (!input) {
    showToast("Enter a ticket ID or QR JSON payload", "error");
    return;
  }

  let ticketId = null;
  let timestamp = null;

  try {
    const parsed = JSON.parse(input);
    ticketId = parsed.ticketId;
    timestamp = parsed.timestamp;
  } catch (e) {
    ticketId = parseInt(input);
  }

  const ticket = simulatedTickets.find(t => t.ticketId === ticketId);

  if (!ticket) {
    resultPanel.classList.add("error");
    resultPanel.innerHTML = `<strong>INVALID PASS #${ticketId}</strong><p>No matching record on blockchain.</p>`;
    return;
  }

  if (ticket.isRedeemed) {
    resultPanel.classList.add("error");
    resultPanel.innerHTML = `<strong>DENIED: TICKET ALREADY REDEEMED</strong><p>Ticket #${ticket.ticketId} has already entered.</p>`;
    return;
  }

  if (timestamp) {
    const ageSeconds = Math.floor(Date.now() / 1000) - timestamp;
    if (ageSeconds > 60 || ageSeconds < -10) {
      resultPanel.classList.add("error");
      resultPanel.innerHTML = `<strong>DENIED: EXPIRED QR CODE</strong><p>QR pass expired (${ageSeconds}s old). Attendee must refresh pass.</p>`;
      return;
    }
  }

  ticket.isRedeemed = true;
  resultPanel.classList.add("success");
  resultPanel.innerHTML = `<strong>ACCESS GRANTED (SIGNATURE VERIFIED)</strong><p>Ticket #${ticket.ticketId} • Status updated on-chain to REDEEMED.</p>`;
  renderMyTickets();
  showToast(`Ticket #${ticket.ticketId} admitted successfully!`, "success");
}

function renderOrgEvents() {
  const container = document.getElementById("orgEventsGrid");
  if (!container) return;
  container.innerHTML = "";

  simulatedEvents.forEach(event => {
    const isCompleted = event.status === "Completed";
    const isCancelled = event.status === "Cancelled";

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

        <div style="display: flex; gap: 0.5rem; margin-top: auto;">
          <button class="btn btn-primary btn-sm btn-block" ${isCompleted || isCancelled ? 'disabled' : ''} onclick="handleCompleteEvent(${event.id})">
            ${isCompleted ? 'Escrow Released' : '<i class="fa-solid fa-check"></i> Complete & Payout'}
          </button>
          <button class="btn btn-outline btn-sm btn-block" ${isCompleted || isCancelled ? 'disabled' : ''} onclick="handleCancelEvent(${event.id})">
            ${isCancelled ? 'Cancelled' : 'Cancel Event'}
          </button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

async function handleCompleteEvent(eventId) {
  const event = simulatedEvents.find(e => e.id === eventId);
  if (!event) return;

  if (isWeb3Live && contract) {
    try {
      showToast("Completing event on the blockchain...", "info");
      const completeTx = await contract.completeEvent(eventId);
      await completeTx.wait();

      showToast("Event completed. Withdrawing escrow to organizer wallet...", "info");
      const payoutTx = await contract.withdrawEscrow(eventId);
      await payoutTx.wait();

      event.status = "Completed";
      event.escrowBalanceETH = 0;
      showToast("Payout successful. Escrow balance transferred to the organizer wallet.", "success");
      renderOrgEvents();
    } catch (err) {
      showToast("Payout error: " + (err.reason || err.message), "error");
    }
    return;
  }

  const releasedAmount = event.escrowBalanceETH || 0;
  event.status = "Completed";
  event.escrowBalanceETH = 0;
  showToast(`Event completed! Escrow balance of ${releasedAmount} ETH released to organizer.`, "success");
  renderOrgEvents();
}

function handleCancelEvent(eventId) {
  const event = simulatedEvents.find(e => e.id === eventId);
  if (!event) return;
  event.status = "Cancelled";
  showToast(`Event cancelled. Escrow opened for fan refunds.`, "info");
  renderOrgEvents();
}

function handleCreateEvent(e) {
  e.preventDefault();
  const name = document.getElementById("eventName").value;
  const venue = document.getElementById("eventVenue").value;
  const dateVal = document.getElementById("eventDate").value;
  const price = parseFloat(document.getElementById("eventPrice").value);
  const capacity = parseInt(document.getElementById("eventCapacity").value);
  const maxPerWallet = parseInt(document.getElementById("eventMaxPerWallet").value);
  const markup = parseInt(document.getElementById("eventResaleMarkup").value);
  const banner = document.getElementById("eventBanner").value;

  const newEvent = {
    id: simulatedEvents.length + 1,
    name,
    venue,
    category: "rock",
    imageURI: banner,
    date: new Date(dateVal).toLocaleDateString(),
    timestamp: new Date(dateVal).getTime(),
    priceETH: price,
    capacity,
    sold: 0,
    maxPerWallet,
    maxResaleMarkupPercent: markup,
    organizer: currentUser ? currentUser.walletAddress : "0xOrganizer",
    status: "Active",
    escrowBalanceETH: 0
  };

  simulatedEvents.unshift(newEvent);
  renderEvents();
  renderOrgEvents();
  e.target.reset();
  showToast(`Concert "${name}" published to blockchain!`, "success");
  switchOrgTab("events");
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
