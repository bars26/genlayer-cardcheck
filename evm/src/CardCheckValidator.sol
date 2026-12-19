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
/// endpoints serve, and agree on a score. Each result is an order, numbered 0, 1, 2, ..., stored on GenLayer with the
/// sha256 of its canonical text. This contract answers in the Validation Registry only what those orders say.
///
/// Base cannot read GenLayer, so no single key is trusted to say what an order was:
/// - Attestors. An order is queued only with signatures from `threshold` distinct attestors (2 of 3 here) over the
///   sha256 of its canonical text. Each attestor reads the order from CardCheck on GenLayer and recomputes that hash
///   before signing (scripts/attest.mjs). Anyone may submit a signed order and pay the gas.
/// - Confirmation. A queued order settles only with one more signature, from an attestor that did not sign it into the
///   queue. That attestor reads GenLayer too and confirms only an order CardCheck recorded. Nothing lands because
///   somebody was silent: if it is down, slow or never asked, the order stays queued and the registry keeps its answer.
/// - Delay and veto. A queued order also waits `delay` seconds, and any single attestor can veto it until it is settled
///   (scripts/watch.mjs). A veto frees the number: it can be queued again, with the order CardCheck recorded.
/// - Settle. After the delay anyone settles the order by sending its fields again with the confirmation; they must hash
///   to the queued hash. Settling answers in the Validation Registry, unless the order does not fit (a request that
///   names another validator, a response over 100, a registry that refuses, a later order for the same request already
///   applied): then it is recorded as refused.
///
/// What is left to trust: that `threshold` + 1 attestors (all three here) do not sign the same forgery. The price is
/// liveness: an attestor can hold an order back, by a veto or by silence, never change one. The demo's three attestor
/// keys are held by one person; the contract enforces the numbers whoever holds them.
contract CardCheckValidator {
    enum State {
        None,
        Queued,
        Applied,
        Refused,
        Vetoed
    }

    uint256 private constant HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    IValidationRegistry public immutable registry;
    uint8 public immutable threshold;
    uint64 public immutable delay;
    address public immutable deployer;
    address[] private _attestors;
    mapping(address => uint8) public attestorIndex; // 1-based; 0: not an attestor

    /// @notice CardCheck's address on GenLayer Studio, for anyone comparing the two chains.
    string public gate;
    /// @notice The next new order number this contract accepts.
    uint64 public nextSeq;

    mapping(uint64 => bytes32) public orderHash; // sha256 of the canonical text, as queued
    mapping(uint64 => State) public state;
    mapping(uint64 => uint64) public readyAt;
    mapping(uint64 => uint256) public queuedBy; // bit i: the attestor with attestorIndex i signed it into the queue
    mapping(uint64 => string) public refused; // why a settled order was not applied
    mapping(uint64 => string) public vetoReason;
    mapping(bytes32 => uint64) public lastSeqOf; // requestHash -> 1 + the last order applied to it (0: none)

    event Queued(uint64 indexed seq, bytes32 hash, uint64 readyAt, uint256 signers);
    event Confirmed(uint64 indexed seq, address indexed by, bytes32 hash);
    event Vetoed(uint64 indexed seq, address indexed by, bytes32 hash, string reason);
    event Applied(uint64 indexed seq, bytes32 indexed requestHash, uint8 response, bytes32 responseHash, bytes32 hash);
    event Refused(uint64 indexed seq, bytes32 indexed requestHash, string why, bytes32 hash);

    error BadConfig();
    error NotDeployer();
    error GateAlreadySet();
    error NotAttestor();
    error OutOfOrder(uint64 expected);
    error BadSignature();
    error UnknownSigner(address signer);
    error DuplicateSigner(address signer);
    error NotEnoughSignatures(uint256 have, uint256 need);
    error NotQueued();
    error TooEarly(uint64 readyAt);
    error ConfirmerSignedTheQueue(address signer);
    error NotTheQueuedOrder();

    constructor(
        IValidationRegistry registry_,
        address[] memory attestors_,
        uint8 threshold_,
        uint64 delay_,
        string memory gate_
    ) {
        uint256 n = attestors_.length;
        // At least one attestor must be left over to confirm what the others queued.
        if (n > 16 || threshold_ < 2 || threshold_ >= n || 2 * uint256(threshold_) <= n) revert BadConfig();
        for (uint256 i = 0; i < n; i++) {
            address a = attestors_[i];
            if (a == address(0) || attestorIndex[a] != 0) revert BadConfig();
            attestorIndex[a] = uint8(i + 1);
            _attestors.push(a);
        }
        registry = registry_;
        threshold = threshold_;
        delay = delay_;
        deployer = msg.sender;
        gate = gate_;
    }

    function attestors() external view returns (address[] memory) {
        return _attestors;
    }

    /// @notice Names CardCheck once, when this contract was deployed before it (each needs the other's address).
    function setGate(string calldata gate_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (bytes(gate).length != 0) revert GateAlreadySet();
        gate = gate_;
    }

    /// @notice What an attestor signs for an order hash (EIP-191 personal_sign of this 32-byte value).
    function attestation(bytes32 hash) public view returns (bytes32) {
        return keccak256(abi.encode("CardCheck order", block.chainid, address(this), hash));
    }

    /// @notice What another attestor signs to let a queued order settle. Not the same value as `attestation`, so a
    /// signature that queues an order can never be passed off as its confirmation.
    function confirmation(bytes32 hash) public view returns (bytes32) {
        return keccak256(abi.encode("CardCheck confirmation", block.chainid, address(this), hash));
    }

    /// @notice Queues CardCheck's order `seq` with `threshold` attestor signatures over its hash. `seq` is the next
    /// number, or a vetoed one queued again. Anyone may call.
    function queue(
        uint64 seq,
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        string calldata tag,
        bytes[] calldata signatures
    ) external returns (bytes32 h) {
        if (seq == nextSeq) nextSeq = seq + 1;
        else if (seq > nextSeq || state[seq] != State.Vetoed) revert OutOfOrder(nextSeq);
        h = sha256(bytes(canonical(seq, requestHash, response, keccak256(bytes(responseURI)), responseHash, tag)));
        uint256 signers = _verify(h, signatures);
        uint64 at = uint64(block.timestamp) + delay;
        orderHash[seq] = h;
        state[seq] = State.Queued;
        readyAt[seq] = at;
        queuedBy[seq] = signers;
        emit Queued(seq, h, at, signers);
    }

    /// @notice Any one attestor stops a queued order, at any time before it is settled (say why: e.g. "CardCheck recorded another
    /// hash for this order").
    function veto(uint64 seq, string calldata reason) external {
        if (attestorIndex[msg.sender] == 0) revert NotAttestor();
        if (state[seq] != State.Queued) revert NotQueued();
        state[seq] = State.Vetoed;
        vetoReason[seq] = reason;
        emit Vetoed(seq, msg.sender, orderHash[seq], reason);
    }

    /// @notice After the delay, anyone settles a queued order by sending its fields again with the confirmation of an
    /// attestor that did not queue it: answers the request in the Validation Registry, or records why not.
    function settle(
        uint64 seq,
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        string calldata tag,
        bytes calldata confirmed
    ) external returns (bool applied) {
        if (state[seq] != State.Queued) revert NotQueued();
        if (block.timestamp < readyAt[seq]) revert TooEarly(readyAt[seq]);
        bytes32 h = sha256(bytes(canonical(seq, requestHash, response, keccak256(bytes(responseURI)), responseHash, tag)));
        if (h != orderHash[seq]) revert NotTheQueuedOrder();
        _checkConfirmation(seq, h, confirmed);
        string memory why = bytes(tag).length > 32
            ? "tag over 32 bytes"
            : lastSeqOf[requestHash] > seq ? "a later order for this request was applied first" : _check(requestHash, response);
        if (bytes(why).length == 0) {
            if (_answer(seq, requestHash, response, responseURI, responseHash, tagWord(tag))) {
                emit Applied(seq, requestHash, response, responseHash, h);
                return true;
            }
            why = "the Validation Registry refused the response";
        }
        state[seq] = State.Refused;
        refused[seq] = why;
        emit Refused(seq, requestHash, why, h);
        return false;
    }

    /// @dev State first: the registry is called with this order already settled.
    function _answer(
        uint64 seq,
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        bytes32 tag
    ) internal returns (bool) {
        uint64 before = lastSeqOf[requestHash];
        state[seq] = State.Applied;
        lastSeqOf[requestHash] = seq + 1;
        try registry.validationResponse(requestHash, response, responseURI, responseHash, tag) {
            return true;
        } catch {
            lastSeqOf[requestHash] = before;
            return false;
        }
    }

    /// @dev The confirmation must come from an attestor whose signature did not queue the order.
    function _checkConfirmation(uint64 seq, bytes32 h, bytes calldata confirmed) internal {
        address confirmer = _recover(_digest(confirmation(h)), confirmed);
        uint8 idx = attestorIndex[confirmer];
        if (idx == 0) revert UnknownSigner(confirmer);
        if (queuedBy[seq] & (1 << idx) != 0) revert ConfirmerSignedTheQueue(confirmer);
        emit Confirmed(seq, confirmer, h);
    }

    function _verify(bytes32 h, bytes[] calldata signatures) internal view returns (uint256 seen) {
        bytes32 digest = _digest(attestation(h));
        uint256 count;
        for (uint256 i = 0; i < signatures.length; i++) {
            address signer = _recover(digest, signatures[i]);
            uint8 idx = attestorIndex[signer];
            if (idx == 0) revert UnknownSigner(signer);
            uint256 bit = 1 << idx;
            if (seen & bit != 0) revert DuplicateSigner(signer);
            seen |= bit;
            count++;
        }
        if (count < threshold) revert NotEnoughSignatures(count, threshold);
    }

    function _digest(bytes32 word) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", word));
    }

    function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address signer) {
        if (sig.length != 65) revert BadSignature();
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (v < 27) v += 27;
        if ((v != 27 && v != 28) || uint256(s) > HALF_N) revert BadSignature();
        signer = ecrecover(digest, v, r, s);
        if (signer == address(0)) revert BadSignature();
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
