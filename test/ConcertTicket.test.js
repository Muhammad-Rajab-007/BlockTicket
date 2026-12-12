
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("BlockTicket Smart Contract - Stages B & C Complete Test Suite", function () {
  let concertTicket;
  let admin, organizer, unapprovedUser, fan1, fan2, scalper, maliciousUser, gateScanner;
  let eventTimestamp;

  const ticketPrice = ethers.parseEther("0.1");
  const totalCapacity = 100;
  const maxPerWallet = 2;
  const defaultMarkup = 10;

  function makeEventArgs(overrides = {}) {
    return {
      name: "Concert",
      venue: "Venue",
      imageURI: "",
      eventTimestamp: eventTimestamp,
      eventEndTimestamp: eventTimestamp + 4 * 60 * 60,
      ticketPrice: ticketPrice,
      totalCapacity: totalCapacity,
      maxPerWallet: maxPerWallet,
      maxResaleMarkupPercent: defaultMarkup,
      ...overrides
    };
  }

  beforeEach(async function () {
    [
      admin,
      organizer,
      unapprovedUser,
      fan1,
      fan2,
      scalper,
      maliciousUser,
      gateScanner
    ] = await ethers.getSigners();

    const ConcertTicket = await ethers.getContractFactory("ConcertTicket");
    concertTicket = await ConcertTicket.connect(admin).deploy();
    await concertTicket.waitForDeployment();

    await concertTicket.connect(admin).approveOrganizer(organizer.address);

    const latestBlock = await ethers.provider.getBlock("latest");
    eventTimestamp = latestBlock.timestamp + 7 * 24 * 60 * 60;
  });

  describe("1. AccessControl & Organizer Approval (Stage C)", function () {
    it("Should allow approved organizer to create an event", async function () {
      const args = makeEventArgs({ name: "Approved Concert" });

      await expect(
        concertTicket.connect(organizer).createEvent(args)
      ).to.emit(concertTicket, "EventCreated");
    });

    it("Should block unapproved user from creating an event", async function () {
      const args = makeEventArgs({ name: "Rogue Concert" });

      await expect(
        concertTicket.connect(unapprovedUser).createEvent(args)
      ).to.be.revertedWithCustomError(
        concertTicket,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("Should allow admin to revoke an organizer", async function () {
      await concertTicket.connect(admin).revokeOrganizer(organizer.address);

      const args = makeEventArgs({ name: "Revoked Concert" });

      await expect(
        concertTicket.connect(organizer).createEvent(args)
      ).to.be.revertedWithCustomError(
        concertTicket,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("2. Pausable Functionality (Stage C)", function () {
    beforeEach(async function () {
      const args = makeEventArgs({ name: "Live Event" });
      await concertTicket.connect(organizer).createEvent(args);
    });

    it("Should allow admin to pause and unpause the contract", async function () {
      await concertTicket.connect(admin).pause();

      await expect(
        concertTicket.connect(fan1).purchaseTicket(1, "GA", {
          value: ticketPrice
        })
      ).to.be.revertedWithCustomError(concertTicket, "EnforcedPause");

      await concertTicket.connect(admin).unpause();

      await expect(
        concertTicket.connect(fan1).purchaseTicket(1, "GA", {
          value: ticketPrice
        })
      ).to.emit(concertTicket, "TicketMinted");
    });

    it("Should reject non-admin from pausing", async function () {
      await expect(
        concertTicket.connect(fan1).pause()
      ).to.be.revertedWithCustomError(
        concertTicket,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("3. Blacklist System (Stage C)", function () {
    beforeEach(async function () {
      const args = makeEventArgs({ name: "Secure Show" });
      await concertTicket.connect(organizer).createEvent(args);
    });

    it("Should block blacklisted wallet from buying tickets", async function () {
      await expect(
        concertTicket.connect(admin).setBlacklist(maliciousUser.address, true)
      )
        .to.emit(concertTicket, "BlacklistUpdated")
        .withArgs(maliciousUser.address, true);

      await expect(
        concertTicket.connect(maliciousUser).purchaseTicket(1, "GA", {
          value: ticketPrice
        })
      ).to.be.revertedWith("Address is blacklisted");
    });
  });

  describe("4. Global Max Resale Markup Ceiling (Stage C)", function () {
    it("Should prevent organizer from setting markup above global ceiling", async function () {
      const args = makeEventArgs({
        name: "Greedy Concert",
        maxResaleMarkupPercent: 60
      });

      await expect(
        concertTicket.connect(organizer).createEvent(args)
      ).to.be.revertedWith("Markup exceeds global ceiling");
    });

    it("Should allow admin to update global ceiling", async function () {
      await concertTicket.connect(admin).setGlobalMaxResaleMarkup(75);

      const args = makeEventArgs({
        name: "Approved High Markup Concert",
        maxResaleMarkupPercent: 60
      });

      await expect(
        concertTicket.connect(organizer).createEvent(args)
      ).to.emit(concertTicket, "EventCreated");
    });
  });

  describe("5. Separation of Concerns - Admin Safeguards (Stage C)", function () {
    beforeEach(async function () {
      const args = makeEventArgs({ name: "Artist Event" });

      await concertTicket.connect(organizer).createEvent(args);

      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });
    });

    it("Admin CANNOT withdraw escrow funds", async function () {
      await concertTicket.connect(organizer).completeEvent(1);

      await expect(
        concertTicket.connect(admin).withdrawEscrow(1)
      ).to.be.revertedWith("Only event organizer can execute");
    });

    it("Admin CANNOT cancel organizer events", async function () {
      await expect(
        concertTicket.connect(admin).cancelEvent(1)
      ).to.be.revertedWith("Only event organizer can execute");
    });

    it("Admin pause CANNOT block fans from claiming refunds on cancelled events", async function () {
      await concertTicket.connect(organizer).cancelEvent(1);
      await concertTicket.connect(admin).pause();

      const initialBal = await ethers.provider.getBalance(fan1.address);

      const tx = await concertTicket.connect(fan1).claimRefund(1);
      const receipt = await tx.wait();
      const gas = receipt.gasUsed * receipt.gasPrice;

      const finalBal = await ethers.provider.getBalance(fan1.address);

      expect(finalBal + gas - initialBal).to.equal(ticketPrice);
    });
  });

  describe("6. Core Ticketing, Escrow & Anti-Scalping Rules (Stage B)", function () {
    beforeEach(async function () {
      const args = makeEventArgs({
        name: "Main Festival",
        maxResaleMarkupPercent: 10
      });

      await concertTicket.connect(organizer).createEvent(args);
    });

    it("Direct transfers are disabled", async function () {
      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      await expect(
        concertTicket.connect(fan1).transferTicket(fan2.address, 1)
      ).to.be.revertedWith(
        "Direct transfers disabled: Use marketplace or purchase"
      );
    });

    it("Primary purchase holds funds in escrow and organizer withdraws after completion", async function () {
      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      const ev = await concertTicket.fetchEvent(1);
      expect(ev.escrowBalance).to.equal(ticketPrice);

      await concertTicket.connect(organizer).completeEvent(1);

      const initialBal = await ethers.provider.getBalance(organizer.address);

      const tx = await concertTicket.connect(organizer).withdrawEscrow(1);
      const receipt = await tx.wait();
      const gas = receipt.gasUsed * receipt.gasPrice;

      const finalBal = await ethers.provider.getBalance(organizer.address);

      expect(finalBal + gas - initialBal).to.equal(ticketPrice);
    });

    it("Anti-scalping cap blocks gouged resale and distributes 5% royalty upon fair sale", async function () {
      await concertTicket.connect(scalper).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      const gougedPrice = ethers.parseEther("0.15");

      await expect(
        concertTicket.connect(scalper).listTicketForResale(1, gougedPrice)
      ).to.be.revertedWith(
        "Anti-scalping: Price exceeds allowed cap"
      );

      const fairPrice = ethers.parseEther("0.105");

      await concertTicket.connect(scalper).listTicketForResale(1, fairPrice);

      const initialOrganizerBal = await ethers.provider.getBalance(organizer.address);
      const initialScalperBal = await ethers.provider.getBalance(scalper.address);

      await concertTicket.connect(fan2).buyResaleTicket(1, {
        value: fairPrice
      });

      const expectedRoyalty = (fairPrice * 5n) / 100n;
      const expectedSellerProceeds = fairPrice - expectedRoyalty;

      const finalOrganizerBal = await ethers.provider.getBalance(organizer.address);
      const finalScalperBal = await ethers.provider.getBalance(scalper.address);

      expect(finalOrganizerBal - initialOrganizerBal).to.equal(expectedRoyalty);
      expect(finalScalperBal - initialScalperBal).to.equal(expectedSellerProceeds);
    });

    it("Allows a maximum of 2 successful resales and rejects the 3rd", async function () {
      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      const resalePrice = ethers.parseEther("0.105");

      // First resale: Fan 1 -> Fan 2
      await concertTicket.connect(fan1).listTicketForResale(1, resalePrice);

      await concertTicket.connect(fan2).buyResaleTicket(1, {
        value: resalePrice
      });

      expect(await concertTicket.resaleCount(1)).to.equal(1);

      // Second resale: Fan 2 -> Scalper
      await concertTicket.connect(fan2).listTicketForResale(1, resalePrice);

      await concertTicket.connect(scalper).buyResaleTicket(1, {
        value: resalePrice
      });

      expect(await concertTicket.resaleCount(1)).to.equal(2);

      // Third resale: Scalper lists, Malicious User attempts to buy
      await concertTicket.connect(scalper).listTicketForResale(1, resalePrice);

      await expect(
        concertTicket.connect(maliciousUser).buyResaleTicket(1, {
          value: resalePrice
        })
      ).to.be.revertedWith("Maximum resale limit reached");

      expect(await concertTicket.resaleCount(1)).to.equal(2);
    });

    it("Does not count cancelled resale listings toward the resale limit", async function () {
      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      const resalePrice = ethers.parseEther("0.105");

      await concertTicket.connect(fan1).listTicketForResale(1, resalePrice);
      await concertTicket.connect(fan1).cancelResaleListing(1);

      expect(await concertTicket.resaleCount(1)).to.equal(0);

      await concertTicket.connect(fan1).listTicketForResale(1, resalePrice);

      await concertTicket.connect(fan2).buyResaleTicket(1, {
        value: resalePrice
      });

      expect(await concertTicket.resaleCount(1)).to.equal(1);
    });

    it("Gate check-in marks ticket as redeemed and blocks double-entry", async function () {
      await concertTicket.connect(organizer).setScannerAuthorization(
        1,
        gateScanner.address,
        true
      );

      await concertTicket.connect(fan1).purchaseTicket(1, "GA", {
        value: ticketPrice
      });

      await expect(
        concertTicket.connect(gateScanner).redeemTicket(1)
      ).to.emit(concertTicket, "TicketRedeemed");

      await expect(
        concertTicket.connect(gateScanner).redeemTicket(1)
      ).to.be.revertedWith("Ticket has already been used");
    });
  });
});
