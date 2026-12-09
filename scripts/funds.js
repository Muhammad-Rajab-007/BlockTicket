const hre = require("hardhat");

async function main() {
  const target = "0x8883a137d8ed99b3a809cCB507d45c51F84938fd";
  const [admin] = await hre.ethers.getSigners();

  const tx = await admin.sendTransaction({
    to: target,
    value: hre.ethers.parseEther("100"),
  });
  await tx.wait();
  console.log("Sent 100 test ETH to", target);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});