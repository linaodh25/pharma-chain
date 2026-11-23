// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// PART 1: BatchRegistry
// Spec: docs/pharmachain.pdf, Section 6.
// Reminder: inherit OpenZeppelin AccessControl only (do NOT inherit IBatchRegistry,
// because both define hasRole). Keep every public signature identical to the PDF.
import "./shared/Shared.sol";
