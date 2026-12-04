// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import "./shared/Shared.sol";

/// @title SerialsAndRecall
/// @notice Verifies individual box serial numbers through one Merkle root per batch,
///         records which serials were sold, and handles recall / un-recall of batches.
/// @dev Reads batch data and roles from the BatchRegistry (through IBatchRegistry) and
///      changes batch status through registry.setStatus. For that call to work in the real
///      system, this contract must be registered with registry.setModule(address, true).
contract SerialsAndRecall {
    /// @notice The registry holding batches and roles (source of truth).
    IBatchRegistry public immutable registry;

    /// @notice Merkle root of all serial numbers of a batch (bytes32(0) = not set yet).
    mapping(bytes32 batchId => bytes32 root) public serialsRoot;

    /// @dev batchId => leaf => already sold?
    mapping(bytes32 => mapping(bytes32 => bool)) private _sold;

    // ---- Events (locked in the roadmap, Section 5) ----
    event SerialsRootSet(bytes32 indexed batchId, bytes32 root);
    event SerialSold(bytes32 indexed batchId, bytes32 indexed leaf, address indexed pharmacy);
    event BatchRecallStatusChanged(bytes32 indexed batchId, bool recalled, address indexed by);

    // ---- Errors specific to this contract ----
    error RootAlreadySet();
    error InvalidRoot();
    error InvalidProof();
    error SerialAlreadySold();
    error InvalidAddress();
    /// @notice recallBatch on a batch that is already recalled (would duplicate the audit trail).
    error AlreadyRecalled();
    /// @notice unrecallBatch on a batch that is not recalled.
    error NotRecalled();

    /// @param registryAddress Address of the BatchRegistry (or of the mock in tests).
    constructor(address registryAddress) {
        if (registryAddress == address(0)) revert InvalidAddress();
        registry = IBatchRegistry(registryAddress);
    }

    /// @notice Store the Merkle root of the serial numbers of a batch. Can be done only once.
    /// @param batchId The batch the serials belong to.
    /// @param root Merkle root built off-chain with the leaf format of shared.ts.
    function setSerialsRoot(bytes32 batchId, bytes32 root) external {
        Batch memory batch = registry.getBatch(batchId); // reverts BatchNotFound if missing
        if (msg.sender != batch.manufacturer) revert NotAuthorized();
        if (root == bytes32(0)) revert InvalidRoot();
        if (serialsRoot[batchId] != bytes32(0)) revert RootAlreadySet();

        serialsRoot[batchId] = root;
        emit SerialsRootSet(batchId, root);
    }

    /// @notice Check whether a serial belongs to a batch and whether it was already sold.
    /// @param batchId The batch of the box.
    /// @param serial The serial number printed on the box.
    /// @param proof Merkle proof for this serial (generated off-chain).
    /// @return valid True if the proof matches the stored root.
    /// @return sold True if this serial was already marked as sold.
    function verifySerial(bytes32 batchId, string calldata serial, bytes32[] calldata proof)
        external
        view
        returns (bool valid, bool sold)
    {
        bytes32 leaf = _leaf(batchId, serial);
        valid = _isValid(batchId, leaf, proof);
        sold = _sold[batchId][leaf];
    }

    /// @notice Mark a serial as sold. Only the pharmacy that currently owns the batch.
    /// @dev A serial presented again after being sold signals a cloned box.
    ///      WHO GDP (TRS 957 Annex 5 s.17, TRS 1025 Annex 7): recalled or expired stock must never
    ///      be supplied, so a sale from such a batch reverts with BatchRecalled / BatchExpired
    ///      (the same rule Custody applies to transfers).
    /// @param batchId The batch of the box.
    /// @param serial The serial number printed on the box.
    /// @param proof Merkle proof for this serial.
    function markSold(bytes32 batchId, string calldata serial, bytes32[] calldata proof) external {
        Batch memory batch = registry.getBatch(batchId); // reverts BatchNotFound if missing
        if (!registry.hasRole(PHARMACY, msg.sender) || batch.currentOwner != msg.sender) {
            revert NotAuthorized();
        }
        if (batch.status == Status.Recalled) revert BatchRecalled();
        if (block.timestamp > batch.expiryDate) revert BatchExpired();

        bytes32 leaf = _leaf(batchId, serial);
        if (!_isValid(batchId, leaf, proof)) revert InvalidProof();
        if (_sold[batchId][leaf]) revert SerialAlreadySold();

        _sold[batchId][leaf] = true;
        emit SerialSold(batchId, leaf, msg.sender);
    }

    /// @notice Recall a batch. Batch manufacturer or REGULATOR.
    /// @param batchId The batch to recall.
    function recallBatch(bytes32 batchId) external {
        Batch memory batch = registry.getBatch(batchId); // reverts BatchNotFound if missing
        if (msg.sender != batch.manufacturer && !registry.hasRole(REGULATOR, msg.sender)) {
            revert NotAuthorized();
        }
        if (batch.status == Status.Recalled) revert AlreadyRecalled();
        registry.setStatus(batchId, Status.Recalled);
        emit BatchRecallStatusChanged(batchId, true, msg.sender);
    }

    /// @notice Undo a recall. REGULATOR only.
    /// @param batchId The batch to reactivate.
    function unrecallBatch(bytes32 batchId) external {
        if (!registry.hasRole(REGULATOR, msg.sender)) revert NotAuthorized();
        Batch memory batch = registry.getBatch(batchId); // reverts BatchNotFound if missing
        if (batch.status != Status.Recalled) revert NotRecalled();
        registry.setStatus(batchId, Status.Active);
        emit BatchRecallStatusChanged(batchId, false, msg.sender);
    }

    // ---- internal helpers ----

    /// @dev leaf = keccak256(bytes.concat(keccak256(abi.encode(batchId, serial)))) -- double hash,
    ///      must be identical to serialLeaf() in test/helpers/shared.ts.
    function _leaf(bytes32 batchId, string calldata serial) private pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(batchId, serial))));
    }

    function _isValid(bytes32 batchId, bytes32 leaf, bytes32[] calldata proof) private view returns (bool) {
        bytes32 root = serialsRoot[batchId];
        return root != bytes32(0) && MerkleProof.verify(proof, root, leaf);
    }
}