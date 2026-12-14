// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice The parts of ERC-8004's Validation Registry this contract uses, as deployed on Base Sepolia at
/// 0x8004C269D0A5647E51E121FeB226200ECE932d55 (implementation 0x657f5bc2…5040): its tag is a bytes32, where the
/// current text of the EIP has a string.
interface IValidationRegistry {
    function validationResponse(
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        bytes32 tag
    ) external;

    function getValidationStatus(bytes32 requestHash)
        external
        view
        returns (
            address validatorAddress,
            uint256 agentId,
            uint8 response,
            bytes32 responseHash,
            bytes32 tag,
            uint256 lastUpdate
        );
}

/// @title CardCheckValidator
/// @notice The validatorAddress an ERC-8004 agent names to have CardCheck validate it. CardCheck is a GenLayer
/// Intelligent Contract: its validators read the agent's registration file, the domains of its endpoints and what those
/// endpoints serve, and agree on a score. Each result is an order, numbered 0, 1, 2, ... This contract applies those
/// orders, in that order and each once, by calling the Validation Registry's validationResponse as the validator.
///
/// - Orders arrive in sequence: order n only after order n - 1, never twice, never skipped.
/// - An order that does not fit (a request that does not name this contract, a response over 100, a registry that
///   refuses it) is recorded as refused and the sequence moves on, so nothing can get stuck.
/// - Every order stores sha256 of the same text CardCheck hashes (`canonical`), which commits to the keccak-256 of the
///   responseURI as sent, so anyone can compare the two chains order by order (the CardCheck site does).
///
/// Trust: the relayer is a watcher. It can delay an order, but it cannot write a score CardCheck did not record without
/// that showing as a mismatch of the two chains, and it cannot reorder, repeat or skip orders.
contract CardCheckValidator {
    IValidationRegistry public immutable registry;
    address public immutable relayer;
    /// @notice CardCheck's address on GenLayer Studio, for anyone comparing the two chains.
    string public gate;
    uint64 public nextSeq;

    mapping(uint64 => bytes32) public orderHash;
    mapping(uint64 => string) public refused; // order -> why it was refused ("" when applied)
    mapping(bytes32 => uint64) public lastSeqOf; // requestHash -> 1 + the last order applied to it (0: none)

    event Applied(uint64 indexed seq, bytes32 indexed requestHash, uint8 response, bytes32 responseHash, bytes32 hash);
    event Refused(uint64 indexed seq, bytes32 indexed requestHash, string why, bytes32 hash);

    error NotRelayer();
    error OutOfOrder(uint64 expected);
    error GateAlreadySet();

    constructor(IValidationRegistry registry_, address relayer_, string memory gate_) {
        registry = registry_;
        relayer = relayer_;
        gate = gate_;
    }

    /// @notice Names CardCheck once, when this contract was deployed before it (each needs the other's address).
    function setGate(string calldata gate_) external {
        if (msg.sender != relayer) revert NotRelayer();
        if (bytes(gate).length != 0) revert GateAlreadySet();
        gate = gate_;
    }

    /// @notice Applies CardCheck's order `seq`: answers the request in the Validation Registry. Only the relayer; only
    /// the next order.
    function applyOrder(
        uint64 seq,
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        string calldata tag
    ) external returns (bool applied) {
        if (msg.sender != relayer) revert NotRelayer();
        if (seq != nextSeq) revert OutOfOrder(nextSeq);
        nextSeq = seq + 1;
        bytes32 h = sha256(bytes(canonical(seq, requestHash, response, keccak256(bytes(responseURI)), responseHash, tag)));
        orderHash[seq] = h;
        string memory why = bytes(tag).length > 32 ? "tag over 32 bytes" : _check(requestHash, response);
        if (bytes(why).length == 0) {
            try registry.validationResponse(requestHash, response, responseURI, responseHash, tagWord(tag)) {}
            catch {
                why = "the Validation Registry refused the response";
            }
        }
        if (bytes(why).length > 0) {
            refused[seq] = why;
            emit Refused(seq, requestHash, why, h);
            return false;
        }
        lastSeqOf[requestHash] = seq + 1;
        emit Applied(seq, requestHash, response, responseHash, h);
        return true;
    }

    function _check(bytes32 requestHash, uint8 response) internal view returns (string memory) {
        if (response > 100) return "response over 100";
        try registry.getValidationStatus(requestHash) returns (
            address validator, uint256, uint8, bytes32, bytes32, uint256
        ) {
            if (validator != address(this)) return "the request names another validator";
        } catch {
            return "no such request in the Validation Registry";
        }
        return "";
    }

    /// @notice The registry's bytes32 tag for a text tag: its bytes, left-aligned and zero-padded ("cardcheck-v1").
    function tagWord(string memory tag) public pure returns (bytes32) {
        return bytes32(bytes(tag));
    }

    /// @notice The text both chains hash for an order: "seq|requestHash|response|uriHash|responseHash|tag", hashes as
    /// 0x and lower-case hex, uriHash = keccak-256 of the responseURI.
    function canonical(
        uint64 seq,
        bytes32 requestHash,
        uint8 response,
        bytes32 uriHash,
        bytes32 responseHash,
        string memory tag
    ) public pure returns (string memory) {
        return string.concat(
            _dec(seq), "|", _hex(requestHash), "|", _dec(response), "|", _hex(uriHash), "|", _hex(responseHash), "|", tag
        );
    }

    function _dec(uint256 v) internal pure returns (string memory) {
        if (v == 0) return "0";
        uint256 n;
        for (uint256 t = v; t != 0; t /= 10) n++;
        bytes memory b = new bytes(n);
        for (; v != 0; v /= 10) b[--n] = bytes1(uint8(48 + v % 10));
        return string(b);
    }

    function _hex(bytes32 v) internal pure returns (string memory) {
        bytes memory b = new bytes(66);
        b[0] = "0";
        b[1] = "x";
        bytes memory digits = "0123456789abcdef";
        for (uint256 i = 0; i < 32; i++) {
            b[2 + 2 * i] = digits[uint8(v[i]) >> 4];
            b[3 + 2 * i] = digits[uint8(v[i]) & 15];
        }
        return string(b);
    }
}
