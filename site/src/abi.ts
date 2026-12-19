import { parseAbi } from "viem";

// As deployed on Base Sepolia: setAgentUri (EIP text: setAgentURI) and bytes32 validation tags (EIP text: string).
export const identityAbi = parseAbi([
  "function register() returns (uint256)",
  "function setAgentUri(uint256 agentId, string newUri)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);
export const validationAbi = parseAbi([
  "function validationRequest(address validatorAddress, uint256 agentId, string requestUri, bytes32 requestHash)",
  "function getValidationStatus(bytes32 requestHash) view returns (address validatorAddress, uint256 agentId, uint8 response, bytes32 responseHash, bytes32 tag, uint256 lastUpdate)",
  "function getSummary(uint256 agentId, address[] validatorAddresses, bytes32 tag) view returns (uint64 count, uint8 avgResponse)",
  "function getAgentValidations(uint256 agentId) view returns (bytes32[])",
  "event ValidationRequest(address indexed validatorAddress, uint256 indexed agentId, string requestUri, bytes32 indexed requestHash)",
]);
export const validatorAbi = parseAbi([
  "function nextSeq() view returns (uint64)",
  "function orderHash(uint64) view returns (bytes32)",
  "function state(uint64) view returns (uint8)",
  "function readyAt(uint64) view returns (uint64)",
  "function refused(uint64) view returns (string)",
  "function vetoReason(uint64) view returns (string)",
  "function lastSeqOf(bytes32) view returns (uint64)",
  "function delay() view returns (uint64)",
  "function threshold() view returns (uint8)",
  "function attestors() view returns (address[])",
]);
