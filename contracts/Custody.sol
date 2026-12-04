// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./shared/Shared.sol";

/// @title Custody
/// @notice Records the two-step handover of a whole batch between
///         manufacturer, distributor and pharmacy.
/// @dev Follows WHO good distribution practice (TRS 957 Annex 5, TRS 1025 Annex 7):
///      supply only between authorised parties (roles read from the registry), receipt must be
///      confirmed by the receiver, recalled or expired stock is never moved, and every holder is
///      recorded in order. For setOwner to work this contract must be registered with
///      registry.setModule(address, true).
contract Custody {
    // ---------- Data ----------

    /// @notice The registry that stores batches and roles.
    IBatchRegistry public immutable registry;


    /// @dev A transfer that was started but not yet accepted.
    struct PendingTransfer {
        address from ; 
        address to ;
    }

    /// @dev batchId => pending transfer (empty `to` means no pending transfer)
    mapping(bytes32 => PendingTransfer) private _pending;

    /// @dev batchId => ordered list of holders (manufacturer first)
    mapping(bytes32 => address[]) private _history;


    // ---------- Events ----------

    /// @notice A holder started handing a batch over to `to` (waiting for acceptance).
    event TransferInitiated(bytes32 indexed batchId, address indexed from, address indexed to);
    /// @notice The receiver accepted: ownership changed in the registry (the delivery receipt).
    event TransferAccepted(bytes32 indexed batchId, address indexed from, address indexed to);
    /// @notice The sender withdrew a pending transfer before acceptance.
    event TransferCancelled(bytes32 indexed batchId, address indexed from);


    // ---------- Errors ----------

    error InvalidAddress();
    error SelfTransfer();
    error NotCurrentOwner();
    error TransferAlreadyPending();
    error NoPendingTransfer();
    error NotPendingReceiver();
    error NotPendingSender();
    error TransferNotAllowed();

    // ---------- Constructor ----------

    /// @param registryAddress The BatchRegistry (or the mock in tests); must not be zero.
    constructor(address registryAddress) {
        if (registryAddress == address(0)) revert InvalidAddress();
        registry = IBatchRegistry(registryAddress);
    }



    // ---------- Internal helpers ----------

    /// @dev Transfer table: manufacturer -> distributor or pharmacy,
    ///      distributor -> pharmacy. Nobody else can send.
    function _isTransferAllowed(address from, address to) internal view returns (bool) {
        if (registry.hasRole(MANUFACTURER, from)) {
            return registry.hasRole(DISTRIBUTOR, to) || registry.hasRole(PHARMACY, to);
        }
        if (registry.hasRole(DISTRIBUTOR, from)) {
            return registry.hasRole(PHARMACY, to);
        }
        return false;
    }

    /// @dev Reverts if the batch is recalled or expired.
    function _requireActive(Batch memory b) internal view {
        if (b.status == Status.Recalled) revert BatchRecalled();
        if (block.timestamp > b.expiryDate) revert BatchExpired();
    }


        // ---------- Transfer: step 1 (sender) ----------

    /// @notice Start handing over a whole batch to `to`. The receiver must accept.
    /// @param batchId The batch to transfer.
    /// @param to The receiver (must be an authorised distributor or pharmacy).
    function initiateTransfer(bytes32 batchId, address to) external {
        if (!registry.batchExists(batchId)) revert BatchNotFound();
        if (to == address(0)) revert InvalidAddress();
        if (to == msg.sender) revert SelfTransfer();

        Batch memory b = registry.getBatch(batchId);
        if (msg.sender != b.currentOwner) revert NotCurrentOwner();
        _requireActive(b);
        if (_pending[batchId].to != address(0)) revert TransferAlreadyPending();
        if (!_isTransferAllowed(msg.sender, to)) revert TransferNotAllowed();

        _pending[batchId] = PendingTransfer(msg.sender, to);
        if (_history[batchId].length == 0) {
            _history[batchId].push(msg.sender);
        }

        emit TransferInitiated(batchId, msg.sender, to);
    }

        // ---------- Transfer: step 2 (receiver) ----------

    /// @notice Accept a pending transfer. This is the digital delivery receipt:
    ///         ownership changes in the registry only now.
    /// @param batchId The batch being received.
    function acceptTransfer(bytes32 batchId) external {
        PendingTransfer memory p = _pending[batchId];
        if (p.to == address(0)) revert NoPendingTransfer();
        if (msg.sender != p.to) revert NotPendingReceiver();

        Batch memory b = registry.getBatch(batchId);
        if (b.currentOwner != p.from) revert NotCurrentOwner();
        _requireActive(b);
        if (!_isTransferAllowed(p.from, p.to)) revert TransferNotAllowed();

        // Effects first: update our own state
        delete _pending[batchId];
        _history[batchId].push(msg.sender);

        // Then the external call to the registry
        registry.setOwner(batchId, msg.sender);

        emit TransferAccepted(batchId, p.from, p.to);
    }

        // ---------- Transfer: cancel (sender) ----------

    /// @notice Cancel a pending transfer before the receiver accepts it.
    /// @param batchId The batch whose pending transfer is cancelled.
    function cancelTransfer(bytes32 batchId) external {
        PendingTransfer memory p = _pending[batchId];
        if (p.to == address(0)) revert NoPendingTransfer();
        if (msg.sender != p.from) revert NotPendingSender();

        delete _pending[batchId];

        emit TransferCancelled(batchId, msg.sender);
    }

    // ---------- Views ----------

    /// @notice Ordered list of holders of a batch (manufacturer first).
    /// @param batchId The batch to look up.
    function getCustodyHistory(bytes32 batchId) external view returns (address[] memory) {
        return _history[batchId];
    }

    
}
