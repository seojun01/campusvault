const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("MockKRW", () => {
  it("decimals is 0 and mint works", async () => {
    const [, a] = await ethers.getSigners();
    const krw = await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"]);
    expect(await krw.decimals()).to.equal(0n);
    await krw.mint(a.address, 12000);
    expect(await krw.balanceOf(a.address)).to.equal(12000n);
  });
});
