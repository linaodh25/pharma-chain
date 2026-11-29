// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MiniCustody {
    mapping(bytes32 => address) public owner;      // من يملك كل دفعة
    mapping(bytes32 => address) public pendingTo;  // لمن تُرسل الآن

    // للتجربة فقط: ينشئ دفعة يملكها المرسل
    function createBatch(bytes32 id) external { owner[id] = msg.sender; }

    function initiateTransfer(bytes32 id, address to) external {
        require(owner[id] == msg.sender, "not owner");
        require(pendingTo[id] == address(0), "already pending");
        pendingTo[id] = to;
    }

    function acceptTransfer(bytes32 id) external {
        require(pendingTo[id] == msg.sender, "not receiver");
        owner[id] = msg.sender;
        pendingTo[id] = address(0);
    }

    function cancelTransfer(bytes32 id) external {
        require(owner[id] == msg.sender, "not owner");
        pendingTo[id] = address(0);
    }
}