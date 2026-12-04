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

  // Create initial demo event
  const oneWeekLater = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const ticketPrice = hre.ethers.parseEther("0.05");

  const signerForEvent = organizer || admin;
  tx = await concertTicket.connect(signerForEvent).createEvent({
    name: "Neon Horizon World Tour",
    venue: "Madison Square Garden, New York",
    imageURI: "https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?auto=format&fit=crop&w=1200&q=80",
    eventTimestamp: oneWeekLater,
    ticketPrice: ticketPrice,
    totalCapacity: 500,
    maxPerWallet: 4,
    maxResaleMarkupPercent: 10
  });
  await tx.wait();
  console.log("✓ Event #1 created with 10% resale cap!");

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
    console.error(error);
    process.exit(1);
  });
