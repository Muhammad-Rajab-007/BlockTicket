
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("----------------------------------------------------");
  console.log(" Deploying BlockTicket Smart Contract (Stage C)");
  console.log("----------------------------------------------------\n");

  const [admin, organizer] = await hre.ethers.getSigners();

  console.log("Deploying contract with Admin account:", admin.address);

  const balance = await hre.ethers.provider.getBalance(admin.address);
  console.log("Admin balance:", hre.ethers.formatEther(balance), "ETH\n");

  // Deploy smart contract
  const ConcertTicket = await hre.ethers.getContractFactory("ConcertTicket");
  const concertTicket = await ConcertTicket.connect(admin).deploy();

  await concertTicket.waitForDeployment();

  const contractAddress = await concertTicket.getAddress();

  console.log(">>> BlockTicket contract deployed to:", contractAddress);

  // Admin approves organizer
  const organizerAddr = organizer ? organizer.address : admin.address;

  console.log(`Approving organizer: ${organizerAddr}...`);

  let tx = await concertTicket.connect(admin).approveOrganizer(organizerAddr);
  await tx.wait();

  // Create initial demo events
  const now = Math.floor(Date.now() / 1000);

  const oneWeekLater = now + 7 * 24 * 60 * 60;
  const twoWeeksLater = now + 14 * 24 * 60 * 60;
  const oneMonthLater = now + 30 * 24 * 60 * 60;

  // Each event lasts six hours
  const eventDuration = 6 * 60 * 60;

  const signerForEvent = organizer || admin;

  // Event 1
  tx = await concertTicket.connect(signerForEvent).createEvent({
    name: "Neon Horizon World Tour",
    venue: "Madison Square Garden, New York",
    imageURI: "https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?auto=format&fit=crop&w=1200&q=80",
    eventTimestamp: oneWeekLater,
    eventEndTimestamp: oneWeekLater + eventDuration,
    ticketPrice: hre.ethers.parseEther("0.05"),
    totalCapacity: 500,
    maxPerWallet: 4,
    maxResaleMarkupPercent: 10
  });

  await tx.wait();
  console.log("Event #1 created with 10% resale cap!");

  // Event 2
  tx = await concertTicket.connect(signerForEvent).createEvent({
    name: "Cyberpunk Symphony Orchestra",
    venue: "Royal Albert Hall, London",
    imageURI: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=1200&q=80",
    eventTimestamp: twoWeeksLater,
    eventEndTimestamp: twoWeeksLater + eventDuration,
    ticketPrice: hre.ethers.parseEther("0.035"),
    totalCapacity: 350,
    maxPerWallet: 2,
    maxResaleMarkupPercent: 15
  });

  await tx.wait();
  console.log("Event #2 created with 15% resale cap!");

  // Event 3
  tx = await concertTicket.connect(signerForEvent).createEvent({
    name: "Electric Valley Festival",
    venue: "Red Rocks Amphitheatre, Colorado",
    imageURI: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=80",
    eventTimestamp: oneMonthLater,
    eventEndTimestamp: oneMonthLater + eventDuration,
    ticketPrice: hre.ethers.parseEther("0.08"),
    totalCapacity: 800,
    maxPerWallet: 6,
    maxResaleMarkupPercent: 12
  });

  await tx.wait();
  console.log("Event #3 created with 12% resale cap!");

  // Save deployment information for frontend
  const frontendConfigDir = path.join(__dirname, "../frontend");

  if (!fs.existsSync(frontendConfigDir)) {
    fs.mkdirSync(frontendConfigDir, { recursive: true });
  }

  const deploymentData = {
    contractAddress: contractAddress,
    adminAddress: admin.address,
    network: hre.network.name,
    chainId: hre.network.config.chainId,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(frontendConfigDir, "deployment.json"),
    JSON.stringify(deploymentData, null, 2)
  );

  console.log("\n====================================================");
  console.log("Deployment completed! Address:", contractAddress);
  console.log("====================================================");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Deployment failed:", error);
    process.exit(1);
  });
