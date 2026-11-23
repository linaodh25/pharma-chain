// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

enum Status { Active, Recalled }
enum VerifyResult { NotFound, Genuine, Recalled, Expired }

struct Batch {
    string  batchNumber;
    string  drugName;
    uint64  manufactureDate;
    uint64  expiryDate;
    address manufacturer;
    address currentOwner;
    Status  status;
}

bytes32 constant REGULATOR    = keccak256("REGULATOR");
bytes32 constant MANUFACTURER = keccak256("MANUFACTURER");
bytes32 constant DISTRIBUTOR  = keccak256("DISTRIBUTOR");
bytes32 constant PHARMACY     = keccak256("PHARMACY");

error NotAuthorized();
error NotModule();
error BatchNotFound();
error BatchRecalled();
error BatchExpired();

interface IBatchRegistry {
    function getBatch(bytes32 batchId) external view returns (Batch memory);
    function batchExists(bytes32 batchId) external view returns (bool);
    function hasRole(bytes32 role, address account) external view returns (bool);
    function setOwner(bytes32 batchId, address newOwner) external;     // Custody only
    function setStatus(bytes32 batchId, Status newStatus) external;    // Serials only
}
