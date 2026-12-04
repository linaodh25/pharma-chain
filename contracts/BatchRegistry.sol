// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// PART 1: BatchRegistry
// Spec: docs/pharmachain.pdf, Section 6.
// Inherits OpenZeppelin AccessControl only (not IBatchRegistry, because both define
// hasRole). The public functions still match IBatchRegistry, so Custody and
// SerialsAndRecall can call this contract through the interface.
import "@openzeppelin/contracts/access/AccessControl.sol";
import "./shared/Shared.sol";

/// @title BatchRegistry
/// @notice Source of truth for PharmaChain: stores every medicine batch, holds every role,
///         answers public verification, and decides which contracts (modules) may change
///         batch data.
contract BatchRegistry is AccessControl {
    // ---------------------------------------------------------------- errors (local)

    /// @notice A batch with the same manufacturer and batch number is already registered.
    error BatchAlreadyExists();

    /// @notice The expiry date is not strictly after the manufacture date, or the batch
    ///         claims to be manufactured in the future.
    error InvalidDates();

    /// @notice The batch number or the drug name is empty (a batch must be identifiable).
    error EmptyField();

    // ---------------------------------------------------------------- events (locked)

    /// @notice Emitted when a manufacturer registers a new batch.
    event BatchRegistered(
        bytes32 indexed batchId,
        address indexed manufacturer,
        string batchNumber,
        string drugName,
        uint64 expiryDate
    );

    /// @notice Emitted when the regulator allows or disallows a module contract.
    event ModuleSet(address indexed module, bool allowed);

    // ---------------------------------------------------------------- storage

    mapping(bytes32 => Batch) private _batches;
    mapping(bytes32 => bool) private _exists;

    /// @notice True for contracts allowed to call setOwner / setStatus (Custody, SerialsAndRecall).
    mapping(address => bool) public isModule;

    // ---------------------------------------------------------------- modifiers

    modifier onlyModule() {
        if (!isModule[msg.sender]) revert NotModule();
        _;
    }

    modifier batchMustExist(bytes32 batchId) {
        if (!_exists[batchId]) revert BatchNotFound();
        _;
    }

    // ---------------------------------------------------------------- constructor

    /// @notice Gives the deployer the REGULATOR role and makes REGULATOR the admin of every role.
    /// @dev Only REGULATOR can grant or revoke roles; nobody can give themselves a role.
    constructor() {
        _setRoleAdmin(REGULATOR, REGULATOR);
        _setRoleAdmin(MANUFACTURER, REGULATOR);
        _setRoleAdmin(DISTRIBUTOR, REGULATOR);
        _setRoleAdmin(PHARMACY, REGULATOR);
        _grantRole(REGULATOR, msg.sender);
    }

    // ---------------------------------------------------------------- manufacturer

    /// @notice Registers a new batch. The caller becomes its manufacturer and first owner.
    /// @dev batchId = keccak256(abi.encode(msg.sender, batchNumber)), so two manufacturers can
    ///      use the same batch number without colliding.
    /// @param batchNumber The manufacturer's batch (lot) number, e.g. "B-001".
    /// @param drugName The medicine name, e.g. "Paracetamol 500mg".
    /// @param mfgDate Manufacture date as a Unix timestamp (seconds).
    /// @param expDate Expiry date as a Unix timestamp (seconds); must be after mfgDate.
    /// @dev WHO GDP (TRS 957 Annex 5, TRS 1025 Annex 7): only identifiable, in-date product may
    ///      enter the supply chain. Reverts with EmptyField for an empty batch number or drug
    ///      name, InvalidDates if expDate <= mfgDate or mfgDate is in the future, and
    ///      BatchExpired if the batch is already past its expiry date.
    /// @return batchId The id of the new batch.
    function registerBatch(
        string calldata batchNumber,
        string calldata drugName,
        uint64 mfgDate,
        uint64 expDate
    ) external returns (bytes32 batchId) {
        if (!hasRole(MANUFACTURER, msg.sender)) revert NotAuthorized();
        if (bytes(batchNumber).length == 0 || bytes(drugName).length == 0) revert EmptyField();
        if (expDate <= mfgDate || mfgDate > block.timestamp) revert InvalidDates();
        if (expDate <= block.timestamp) revert BatchExpired();

        batchId = keccak256(abi.encode(msg.sender, batchNumber));
        if (_exists[batchId]) revert BatchAlreadyExists();

        _batches[batchId] = Batch({
            batchNumber: batchNumber,
            drugName: drugName,
            manufactureDate: mfgDate,
            expiryDate: expDate,
            manufacturer: msg.sender,
            currentOwner: msg.sender,
            status: Status.Active
        });
        _exists[batchId] = true;

        emit BatchRegistered(batchId, msg.sender, batchNumber, drugName, expDate);
    }

    // ---------------------------------------------------------------- public reads

    /// @notice Public verification: tells anyone whether a batch is genuine.
    /// @dev Recalled is checked before Expired. Expiry is never stored; it is computed here.
    /// @param batchId The batch to check.
    /// @return NotFound, Recalled, Expired or Genuine.
    function verifyBatch(bytes32 batchId) external view returns (VerifyResult) {
        if (!_exists[batchId]) return VerifyResult.NotFound;
        Batch storage b = _batches[batchId];
        if (b.status == Status.Recalled) return VerifyResult.Recalled;
        if (block.timestamp > b.expiryDate) return VerifyResult.Expired;
        return VerifyResult.Genuine;
    }

    /// @notice Returns all stored data of a batch.
    /// @param batchId The batch to read.
    /// @return The batch; reverts with BatchNotFound if it does not exist.
    function getBatch(bytes32 batchId)
        external
        view
        batchMustExist(batchId)
        returns (Batch memory)
    {
        return _batches[batchId];
    }

    /// @notice Tells whether a batch id has been registered.
    /// @param batchId The batch to check.
    /// @return True if the batch exists.
    function batchExists(bytes32 batchId) external view returns (bool) {
        return _exists[batchId];
    }

    // hasRole(bytes32 role, address account) comes from OpenZeppelin AccessControl.

    // ---------------------------------------------------------------- regulator

    /// @notice Allows or disallows a contract to change batch data (setOwner / setStatus).
    /// @param module The contract address (Custody or SerialsAndRecall).
    /// @param allowed True to allow, false to remove.
    function setModule(address module, bool allowed) external {
        if (!hasRole(REGULATOR, msg.sender)) revert NotAuthorized();
        isModule[module] = allowed;
        emit ModuleSet(module, allowed);
    }

    // ---------------------------------------------------------------- modules only

    /// @notice Changes the current owner of a batch. Called by Custody after a transfer.
    /// @param batchId The batch being transferred.
    /// @param newOwner The address that now holds the batch.
    function setOwner(bytes32 batchId, address newOwner)
        external
        onlyModule
        batchMustExist(batchId)
    {
        _batches[batchId].currentOwner = newOwner;
    }

    /// @notice Changes the status of a batch (Active or Recalled). Called by SerialsAndRecall.
    /// @param batchId The batch to update.
    /// @param newStatus The new status.
    function setStatus(bytes32 batchId, Status newStatus)
        external
        onlyModule
        batchMustExist(batchId)
    {
        _batches[batchId].status = newStatus;
    }
}
