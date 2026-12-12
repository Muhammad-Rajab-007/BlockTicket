const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("BlockTicket - Stage D: Cryptographic QR Gate Verification", function () {
  let concertTicket;
  let admin, organizer, fan, gateScanner, impostor;
  let eventTimestamp;
  const ticketPrice = ethers.parseEther("0.05");

  // Helper verifying gatekeeper logic (mirrors gate scanner app)
  async function verifyAndRedeemGatePass({
    contract,
    scannerSigner,
    payload,
    maxFreshnessSeconds = 60
  }) {
    const { ticketId, timestamp, signature } = payload;
    const now = Math.floor(Date.now() / 1000);

    // 1. Freshness check (~60s window)
    if (Math.abs(now - timestamp) > maxFreshnessSeconds) {
      return { success: false, reason: "EXPIRED_QR: QR pass expired. Please regenerate." };
    }

    // 2. Cryptographic signature check
    const message = `BlockTicket: Gate Pass\nTicket ID: ${ticketId}\nTimestamp: ${timestamp}`;
    const recoveredAddress = ethers.verifyMessage(message, signature);

    // 3. On-chain ownership & active status check
    const ticketInfo = await contract.getTicket(ticketId);
    // ticketInfo: [ticketId, eventId, seatNumber, tier, isRedeemed, currentOwner]
    const onChainOwner = ticketInfo[5];
    const isRedeemed = ticketInfo[4];

    if (recoveredAddress.toLowerCase() !== onChainOwner.toLowerCase()) {
      return { success: false, reason: "INVALID_SIGNATURE: Signer does not own this ticket!" };
    }

    if (isRedeemed) {
      return { success: false, reason: "ALREADY_REDEEMED: Ticket has already been used for entry." };
    }

    // 4. On-chain redemption execution by scanner
    const tx = await contract.connect(scannerSigner).redeemTicket(ticketId);
    await tx.wait();

    return { success: true, ticketId, attendee: onChainOwner };
  }

  beforeEach(async function () {
    [admin, organizer, fan, gateScanner, impostor] = await ethers.getSigners();

    const ConcertTicket = await ethers.getContractFactory("ConcertTicket");
    concertTicket = await ConcertTicket.connect(admin).deploy();
    await concertTicket.waitForDeployment();

    // Admin approves organizer
    await concertTicket.connect(admin).approveOrganizer(organizer.address);

    const latestBlock = await ethers.provider.getBlock("latest");
    eventTimestamp = latestBlock.timestamp + 7 * 24 * 60 * 60;

    // Create event and authorize gate scanner
    await concertTicket.connect(organizer).createEvent({
      name: "Cyber Sound Festival",
      venue: "Metropolis Arena",
      imageURI: "",
      eventTimestamp: eventTimestamp,
      eventEndTimestamp: eventTimestamp + 4 * 60 * 60,
      ticketPrice: ticketPrice,
      totalCapacity: 500,
      maxPerWallet: 4,
      maxResaleMarkupPercent: 10
    });

    await concertTicket.connect(organizer).setScannerAuthorization(1, gateScanner.address, true);

    // Fan mints ticket #1
    await concertTicket.connect(fan).purchaseTicket(1, "VIP Lounge", { value: ticketPrice });
  });

  it("Should successfully verify and admit fan with fresh cryptographic QR signature", async function () {
    const timestamp = Math.floor(Date.now() / 1000);
    const message = `BlockTicket: Gate Pass\nTicket ID: 1\nTimestamp: ${timestamp}`;
    const signature = await fan.signMessage(message);

    const qrPayload = {
      ticketId: 1,
      timestamp: timestamp,
      signature: signature
    };

    const result = await verifyAndRedeemGatePass({
      contract: concertTicket,
      scannerSigner: gateScanner,
      payload: qrPayload
    });

    expect(result.success).to.be.true;
    expect(result.attendee).to.equal(fan.address);

    // Verify ticket is now marked redeemed on-chain
    const ticket = await concertTicket.getTicket(1);
    expect(ticket[4]).to.be.true; // isRedeemed == true
  });

  it("Should REJECT QR pass if timestamp is older than 60 seconds (expired screenshot)", async function () {
    const staleTimestamp = Math.floor(Date.now() / 1000) - 120; // 2 minutes old
    const message = `BlockTicket: Gate Pass\nTicket ID: 1\nTimestamp: ${staleTimestamp}`;
    const signature = await fan.signMessage(message);

    const qrPayload = {
      ticketId: 1,
      timestamp: staleTimestamp,
      signature: signature
    };

    const result = await verifyAndRedeemGatePass({
      contract: concertTicket,
      scannerSigner: gateScanner,
      payload: qrPayload,
      maxFreshnessSeconds: 60
    });

    expect(result.success).to.be.false;
    expect(result.reason).to.include("EXPIRED_QR");
  });

  it("Should REJECT fraudulent pass signed by an impostor", async function () {
    const timestamp = Math.floor(Date.now() / 1000);
    const message = `BlockTicket: Gate Pass\nTicket ID: 1\nTimestamp: ${timestamp}`;
    // Impostor attempts to sign for Fan's ticket
    const fakeSignature = await impostor.signMessage(message);

    const qrPayload = {
      ticketId: 1,
      timestamp: timestamp,
      signature: fakeSignature
    };

    const result = await verifyAndRedeemGatePass({
      contract: concertTicket,
      scannerSigner: gateScanner,
      payload: qrPayload
    });

    expect(result.success).to.be.false;
    expect(result.reason).to.include("INVALID_SIGNATURE");
  });

  it("Should REJECT entry if ticket was already redeemed", async function () {
    const timestamp1 = Math.floor(Date.now() / 1000);
    const msg1 = `BlockTicket: Gate Pass\nTicket ID: 1\nTimestamp: ${timestamp1}`;
    const sig1 = await fan.signMessage(msg1);

    // First scan succeeds
    await verifyAndRedeemGatePass({
      contract: concertTicket,
      scannerSigner: gateScanner,
      payload: { ticketId: 1, timestamp: timestamp1, signature: sig1 }
    });

    // Second scan with fresh signature must fail because already redeemed
    const timestamp2 = Math.floor(Date.now() / 1000);
    const msg2 = `BlockTicket: Gate Pass\nTicket ID: 1\nTimestamp: ${timestamp2}`;
    const sig2 = await fan.signMessage(msg2);

    const result = await verifyAndRedeemGatePass({
      contract: concertTicket,
      scannerSigner: gateScanner,
      payload: { ticketId: 1, timestamp: timestamp2, signature: sig2 }
    });

    expect(result.success).to.be.false;
    expect(result.reason).to.include("ALREADY_REDEEMED");
  });
});
