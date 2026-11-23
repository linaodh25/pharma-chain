// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../shared/Shared.sol";

/// @notice TEST ONLY. No access control. Never deploy outside tests.
contract MockBatchRegistry is IBatchRegistry {
    mapping(bytes32 => Batch) private _batches;
    mapping(bytes32 => bool) private _exists;
    mapping(bytes32 => mapping(address => bool)) private _roles;

    function mockCreateBatch(
        bytes32 batchId,
        address manufacturer,
        address owner,
        uint64 expiryDate
    ) external {
        _batches[batchId] = Batch(
            "B-001", "Paracetamol 500mg",
            uint64(block.timestamp), expiryDate,
            manufacturer, owner, Status.Active
        );
        _exists[batchId] = true;
    }

    function mockGrantRole(bytes32 role, address account) external {
        _roles[role][account] = true;
    }

    function getBatch(bytes32 batchId) external view returns (Batch memory) {
        if (!_exists[batchId]) revert BatchNotFound();
        return _batches[batchId];
    }

    function batchExists(bytes32 batchId) external view returns (bool) {
        return _exists[batchId];
    }

    function hasRole(bytes32 role, address account) external view returns (bool) {
        return _roles[role][account];
    }

    function setOwner(bytes32 batchId, address newOwner) external {
        _batches[batchId].currentOwner = newOwner;
    }

    function setStatus(bytes32 batchId, Status newStatus) external {
        _batches[batchId].status = newStatus;
    }
}
