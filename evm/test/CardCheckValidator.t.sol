// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {CardCheckValidator, IValidationRegistry} from "../src/CardCheckValidator.sol";

/// @dev The Validation Registry's logic as deployed on Base Sepolia (implementation 0x657f5bc2…5040, bytes32 tags),
/// without the proxy and the Identity Registry: requests are opened directly by the test.
contract MiniValidationRegistry is IValidationRegistry {
    struct Status {
        address validatorAddress;
        uint256 agentId;
        uint8 response;
        bytes32 responseHash;
        bytes32 tag;
        uint256 lastUpdate;
        bool hasResponse;
    }

    mapping(bytes32 => Status) public validations;
    bool public broken;

    event ValidationResponse(
        address indexed validatorAddress,
        uint256 indexed agentId,
        bytes32 indexed requestHash,
        uint8 response,
        string responseURI,
        bytes32 responseHash,
        bytes32 tag
    );

    function open(address validatorAddress, uint256 agentId, bytes32 requestHash) external {
        require(validations[requestHash].validatorAddress == address(0), "exists");
        validations[requestHash].validatorAddress = validatorAddress;
        validations[requestHash].agentId = agentId;
    }

    function breakIt() external {
        broken = true;
    }

    function validationResponse(
        bytes32 requestHash,
        uint8 response,
        string calldata responseURI,
        bytes32 responseHash,
        bytes32 tag
    ) external {
        require(!broken, "broken");
        Status storage s = validations[requestHash];
        require(s.validatorAddress != address(0), "unknown");
        require(msg.sender == s.validatorAddress, "not validator");
        require(response <= 100, "resp>100");
        s.response = response;
        s.responseHash = responseHash;
        s.tag = tag;
        s.lastUpdate = block.timestamp;
        s.hasResponse = true;
        emit ValidationResponse(s.validatorAddress, s.agentId, requestHash, response, responseURI, responseHash, tag);
    }

    function getValidationStatus(bytes32 requestHash)
        external
        view
        returns (address, uint256, uint8, bytes32, bytes32, uint256)
    {
        Status memory s = validations[requestHash];
        require(s.validatorAddress != address(0), "unknown");
        return (s.validatorAddress, s.agentId, s.response, s.responseHash, s.tag, s.lastUpdate);
    }
}

/// @dev Shared setup: three attestors, two must sign, the third confirms, one hour of delay.
abstract contract Base is Test {
    MiniValidationRegistry reg;
    CardCheckValidator v;
    uint256[3] pk = [uint256(0xA11CE), uint256(0xB0B), uint256(0xCA401)];
    address[3] att;
    uint64 constant DELAY = 3600;
    bytes32 constant REQ = bytes32(uint256(0xabababababababababababababababababababababababababababababababab));
    bytes32 constant RESP = bytes32(uint256(0xcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd));
    string constant URI = "data:application/json;base64,eyJhIjoxfQ==";
    string constant TAG = "cardcheck-v1";

    function setUp() public virtual {
        reg = new MiniValidationRegistry();
        address[] memory a = new address[](3);
        for (uint256 i = 0; i < 3; i++) {
            att[i] = vm.addr(pk[i]);
            a[i] = att[i];
        }
        v = new CardCheckValidator(reg, a, 2, DELAY, "");
        reg.open(address(v), 56, REQ);
    }

    function _hash(uint64 seq, bytes32 req, uint8 response, string memory uri, string memory tag)
        internal
        view
        returns (bytes32)
    {
        return sha256(bytes(v.canonical(seq, req, response, keccak256(bytes(uri)), RESP, tag)));
    }

    function _sig(uint256 key, bytes32 h) internal view returns (bytes memory) {
        bytes32 d = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.attestation(h)));
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, d);
        return abi.encodePacked(r, s, vv);
    }

    function _confirm(uint256 key, bytes32 h) internal view returns (bytes memory) {
        bytes32 d = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.confirmation(h)));
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, d);
        return abi.encodePacked(r, s, vv);
    }

    function _sigs(uint256 k1, uint256 k2, bytes32 h) internal view returns (bytes[] memory s) {
        s = new bytes[](2);
        s[0] = _sig(k1, h);
        s[1] = _sig(k2, h);
    }

    function _queue(uint64 seq, bytes32 req, uint8 response, string memory uri, string memory tag) internal {
        bytes[] memory sigs = _sigs(pk[0], pk[1], _hash(seq, req, response, uri, tag));
        v.queue(seq, req, response, uri, RESP, tag, sigs);
    }

    function _settle(uint64 seq, bytes32 req, uint8 response, string memory uri, string memory tag)
        internal
        returns (bool)
    {
        bytes memory c = _confirm(pk[2], _hash(seq, req, response, uri, tag));
        return v.settle(seq, req, response, uri, RESP, tag, c);
    }

    /// Queue with two attestors, wait out the delay, settle.
    function _land(uint64 seq, bytes32 req, uint8 response) internal returns (bool) {
        _queue(seq, req, response, URI, TAG);
        vm.warp(block.timestamp + DELAY);
        return _settle(seq, req, response, URI, TAG);
    }
}

contract CardCheckValidatorTest is Base {
    function test_canonicalMatchesCardCheck() public view {
        // The same inputs as tests/direct/test_card_check.py::test_order_hash_vector.
        bytes32 uriHash = keccak256(bytes(URI));
        assertEq(uriHash, 0xe0eb2ff73027fb967f8aac3ed48f1322847e9e3e5a4cca68524cd41745e611cb);
        assertEq(
            v.canonical(7, REQ, 85, uriHash, RESP, TAG),
            "7|0xabababababababababababababababababababababababababababababababab|85|0xe0eb2ff73027fb967f8aac3ed48f1322847e9e3e5a4cca68524cd41745e611cb|0xcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd|cardcheck-v1"
        );
        assertEq(
            sha256(bytes(v.canonical(7, REQ, 85, uriHash, RESP, TAG))),
            0xf2e24eea64a07fed2fcf4bd1f43738744b8f055ed618413df988090f11d4db51
        );
    }

    function test_config() public view {
        assertEq(v.threshold(), 2);
        assertEq(v.delay(), DELAY);
        address[] memory a = v.attestors();
        assertEq(a.length, 3);
        assertEq(a[2], att[2]);
        assertEq(v.attestorIndex(att[1]), 2);
        assertEq(v.attestorIndex(address(this)), 0);
    }

    function test_badConfigsAreRefused() public {
        address[] memory a = new address[](3);
        a[0] = att[0];
        a[1] = att[1];
        a[2] = att[2];
        vm.expectRevert(CardCheckValidator.BadConfig.selector);
        new CardCheckValidator(reg, a, 1, DELAY, ""); // one key alone
        vm.expectRevert(CardCheckValidator.BadConfig.selector);
        new CardCheckValidator(reg, a, 4, DELAY, "");
        address[] memory four = new address[](4);
        for (uint256 i = 0; i < 3; i++) four[i] = a[i];
        four[3] = address(0xD);
        vm.expectRevert(CardCheckValidator.BadConfig.selector);
        new CardCheckValidator(reg, four, 2, DELAY, ""); // 2 of 4 is not a majority
        vm.expectRevert(CardCheckValidator.BadConfig.selector);
        new CardCheckValidator(reg, a, 3, DELAY, ""); // nobody left to confirm
        a[2] = a[0];
        vm.expectRevert(CardCheckValidator.BadConfig.selector);
        new CardCheckValidator(reg, a, 2, DELAY, ""); // the same key twice
    }

    function test_queuedThenSettledAnswersTheRegistry() public {
        bytes32 h = _hash(0, REQ, 85, URI, TAG);
        _queue(0, REQ, 85, URI, TAG);
        assertEq(uint8(v.state(0)), uint8(CardCheckValidator.State.Queued));
        assertEq(v.orderHash(0), h);
        assertEq(v.readyAt(0), block.timestamp + DELAY);
        assertEq(v.nextSeq(), 1);
        (,, uint8 before,,, uint256 lastUpdate) = reg.getValidationStatus(REQ);
        assertEq(lastUpdate, 0); // nothing in the registry while queued
        assertEq(before, 0);

        bytes memory early = _confirm(pk[2], h);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.TooEarly.selector, uint64(block.timestamp + DELAY)));
        v.settle(0, REQ, 85, URI, RESP, TAG, early);

        vm.warp(block.timestamp + DELAY);
        bytes memory c = _confirm(pk[2], h);
        vm.prank(address(0x5E77)); // anyone settles
        assertTrue(v.settle(0, REQ, 85, URI, RESP, TAG, c));
        (address validator, uint256 agentId, uint8 response, bytes32 rh, bytes32 tag,) = reg.getValidationStatus(REQ);
        assertEq(validator, address(v));
        assertEq(agentId, 56);
        assertEq(response, 85);
        assertEq(rh, RESP);
        assertEq(tag, bytes32("cardcheck-v1"));
        assertEq(uint8(v.state(0)), uint8(CardCheckValidator.State.Applied));
        assertEq(v.lastSeqOf(REQ), 1);
    }

    function test_settleNeedsTheQueuedFields() public {
        _queue(0, REQ, 85, URI, TAG);
        vm.warp(block.timestamp + DELAY);
        bytes memory c90 = _confirm(pk[2], _hash(0, REQ, 90, URI, TAG));
        vm.expectRevert(CardCheckValidator.NotTheQueuedOrder.selector);
        v.settle(0, REQ, 90, URI, RESP, TAG, c90);
        assertTrue(_settle(0, REQ, 85, URI, TAG));
        bytes memory c = _confirm(pk[2], _hash(0, REQ, 85, URI, TAG));
        vm.expectRevert(CardCheckValidator.NotQueued.selector);
        v.settle(0, REQ, 85, URI, RESP, TAG, c); // once
    }

    function test_ordersAreNumberedInSequence() public {
        bytes[] memory s1 = _sigs(pk[0], pk[1], _hash(1, REQ, 85, URI, TAG));
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.OutOfOrder.selector, uint64(0)));
        v.queue(1, REQ, 85, URI, RESP, TAG, s1);
        _queue(0, REQ, 85, URI, TAG);
        bytes[] memory s0 = _sigs(pk[0], pk[2], _hash(0, REQ, 85, URI, TAG));
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.OutOfOrder.selector, uint64(1)));
        v.queue(0, REQ, 85, URI, RESP, TAG, s0); // not twice
    }

    function test_aLaterOrderUpdatesTheResponse() public {
        _land(0, REQ, 100);
        _land(1, REQ, 0);
        (,, uint8 response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 0);
        assertEq(v.lastSeqOf(REQ), 2);
    }

    function test_anOlderOrderSettledLateDoesNotOverwrite() public {
        _queue(0, REQ, 100, URI, TAG);
        _queue(1, REQ, 0, URI, TAG);
        vm.warp(block.timestamp + DELAY);
        assertTrue(_settle(1, REQ, 0, URI, TAG));
        assertFalse(_settle(0, REQ, 100, URI, TAG));
        assertEq(v.refused(0), "a later order for this request was applied first");
        (,, uint8 response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 0);
    }

    function test_refusesARequestForAnotherValidator() public {
        bytes32 other = keccak256("other");
        reg.open(address(0x1234), 7, other);
        assertFalse(_land(0, other, 100));
        assertEq(v.refused(0), "the request names another validator");
        assertEq(uint8(v.state(0)), uint8(CardCheckValidator.State.Refused));
        assertTrue(_land(1, REQ, 100)); // the sequence moved on
    }

    function test_refusesAnUnknownRequest() public {
        assertFalse(_land(0, keccak256("nope"), 100));
        assertEq(v.refused(0), "no such request in the Validation Registry");
    }

    function test_refusesAResponseOver100() public {
        assertFalse(_land(0, REQ, 101));
        assertEq(v.refused(0), "response over 100");
        (,,,,, uint256 lastUpdate) = reg.getValidationStatus(REQ);
        assertEq(lastUpdate, 0);
    }

    function test_aRegistryThatRefusesIsRecorded() public {
        reg.breakIt();
        assertFalse(_land(0, REQ, 50));
        assertEq(v.refused(0), "the Validation Registry refused the response");
        assertEq(v.lastSeqOf(REQ), 0);
    }

    function test_refusesATagOver32Bytes() public {
        string memory long = "a-tag-that-is-longer-than-32-bytes";
        _queue(0, REQ, 50, URI, long);
        vm.warp(block.timestamp + DELAY);
        assertFalse(_settle(0, REQ, 50, URI, long));
        assertEq(v.refused(0), "tag over 32 bytes");
    }

    function test_setGateOnceByTheDeployer() public {
        vm.prank(att[0]);
        vm.expectRevert(CardCheckValidator.NotDeployer.selector);
        v.setGate("0x1");
        v.setGate("0xCardCheck");
        assertEq(v.gate(), "0xCardCheck");
        vm.expectRevert(CardCheckValidator.GateAlreadySet.selector);
        v.setGate("0x2");
    }

    function test_hashCommitsToTheUriAsSent() public {
        assertTrue(_hash(0, REQ, 85, URI, TAG) != _hash(0, REQ, 85, "data:application/json;base64,eyJhIjoyfQ==", TAG));
    }
}

/// @dev The steward's case and its relatives: an order CardCheck never recorded.
contract CardCheckValidatorForgeryTest is Base {
    bytes32 genuine;
    bytes32 forged;

    function setUp() public override {
        super.setUp();
        genuine = _hash(0, REQ, 15, URI, TAG); // what CardCheck recorded
        forged = _hash(0, REQ, 95, URI, TAG); // another in-range score with the original evidence hash
    }

    function test_oneKeyAloneCannotQueue() public {
        bytes[] memory one = new bytes[](1);
        one[0] = _sig(pk[0], forged);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.NotEnoughSignatures.selector, 1, 2));
        v.queue(0, REQ, 95, URI, RESP, TAG, one);
        assertEq(v.nextSeq(), 0);
    }

    function test_theSameKeyTwiceIsOneSigner() public {
        bytes[] memory twice = _sigs(pk[0], pk[0], forged);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.DuplicateSigner.selector, att[0]));
        v.queue(0, REQ, 95, URI, RESP, TAG, twice);
    }

    function test_aKeyThatIsNoAttestorCannotSign() public {
        uint256 rogue = 0xBAD;
        bytes[] memory s = _sigs(pk[0], rogue, forged);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.UnknownSigner.selector, vm.addr(rogue)));
        v.queue(0, REQ, 95, URI, RESP, TAG, s);
    }

    function test_signaturesForOneOrderDoNotQueueAnother() public {
        // Two attestors signed the genuine order; the same signatures with another score recover to other addresses.
        bytes[] memory s = _sigs(pk[0], pk[1], genuine);
        vm.expectPartialRevert(CardCheckValidator.UnknownSigner.selector);
        v.queue(0, REQ, 95, URI, RESP, TAG, s);
    }

    function test_signaturesAreBoundToThisContractAndChain() public {
        address[] memory a = new address[](3);
        for (uint256 i = 0; i < 3; i++) a[i] = att[i];
        CardCheckValidator other = new CardCheckValidator(reg, a, 2, DELAY, "");
        bytes[] memory s = _sigs(pk[0], pk[1], genuine); // signed for `v`
        vm.expectPartialRevert(CardCheckValidator.UnknownSigner.selector);
        other.queue(0, REQ, 15, URI, RESP, TAG, s);
    }

    function test_aForgeryByTwoKeysIsVetoedByTheThird() public {
        v.queue(0, REQ, 95, URI, RESP, TAG, _sigs(pk[0], pk[1], forged));
        vm.warp(block.timestamp + DELAY - 1);
        vm.prank(att[2]); // the watcher sees a hash CardCheck never recorded
        v.veto(0, "CardCheck recorded another hash for order 0");
        assertEq(uint8(v.state(0)), uint8(CardCheckValidator.State.Vetoed));
        vm.warp(block.timestamp + 1);
        bytes memory c = _confirm(pk[2], forged);
        vm.expectRevert(CardCheckValidator.NotQueued.selector);
        v.settle(0, REQ, 95, URI, RESP, TAG, c);
        (,,,,, uint256 lastUpdate) = reg.getValidationStatus(REQ);
        assertEq(lastUpdate, 0); // the registry never saw 95

        // The number is queued again with the order CardCheck recorded, signed by attestors 2 and 3.
        v.queue(0, REQ, 15, URI, RESP, TAG, _sigs(pk[1], pk[2], genuine));
        assertEq(v.orderHash(0), genuine);
        vm.warp(block.timestamp + DELAY);
        // This time attestor 3 helped queue it, so attestor 1 confirms.
        assertTrue(v.settle(0, REQ, 15, URI, RESP, TAG, _confirm(pk[0], genuine)));
        (,, uint8 response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 15);
    }

    /// The v1.1 review's case: a genuine 15 has landed; attestors 1 and 2 then queue a later 95 for the same request and
    /// attestor 3 stays silent past the delay.
    function test_aLaterConflictingScoreCannotSettleWhileTheThirdIsSilent() public {
        assertTrue(_land(0, REQ, 15));
        bytes32 later = _hash(1, REQ, 95, URI, TAG);
        v.queue(1, REQ, 95, URI, RESP, TAG, _sigs(pk[0], pk[1], later));
        vm.warp(block.timestamp + 365 days);

        bytes[5] memory tries;
        tries[0] = ""; // nothing
        tries[1] = _confirm(pk[0], later); // an attestor that queued it confirms its own order
        tries[2] = _sig(pk[2], genuine); // attestor 3's signatures over the genuine order
        tries[3] = _confirm(pk[2], genuine);
        tries[4] = _confirm(0xBAD, later); // a key that is no attestor
        for (uint256 i = 0; i < 5; i++) {
            (bool ok,) = address(v).call(abi.encodeCall(v.settle, (1, REQ, 95, URI, RESP, TAG, tries[i])));
            assertFalse(ok);
        }
        (,, uint8 response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 15);
        assertEq(v.lastSeqOf(REQ), 1);

        vm.prank(att[2]); // however late, the veto still works and frees the number
        v.veto(1, "CardCheck has no order 1");
        assertTrue(_land(1, REQ, 40)); // the order CardCheck did record
        (,, response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 40);
    }

    function test_confirmationErrors() public {
        _queue(0, REQ, 15, URI, TAG);
        vm.warp(block.timestamp + DELAY);
        bytes memory own = _confirm(pk[1], genuine);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.ConfirmerSignedTheQueue.selector, att[1]));
        v.settle(0, REQ, 15, URI, RESP, TAG, own);
        bytes memory rogue = _confirm(0xBAD, genuine);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.UnknownSigner.selector, vm.addr(0xBAD)));
        v.settle(0, REQ, 15, URI, RESP, TAG, rogue);
        bytes memory queueSig = _sig(pk[2], genuine); // signs `attestation`, not `confirmation`
        vm.expectPartialRevert(CardCheckValidator.UnknownSigner.selector);
        v.settle(0, REQ, 15, URI, RESP, TAG, queueSig);
        vm.expectRevert(CardCheckValidator.BadSignature.selector);
        v.settle(0, REQ, 15, URI, RESP, TAG, "");
        assertEq(uint8(v.state(0)), uint8(CardCheckValidator.State.Queued));
    }

    function test_aConfirmationCannotQueue() public {
        bytes[] memory s = new bytes[](2);
        s[0] = _sig(pk[0], genuine);
        s[1] = _confirm(pk[2], genuine);
        vm.expectPartialRevert(CardCheckValidator.UnknownSigner.selector);
        v.queue(0, REQ, 15, URI, RESP, TAG, s);
    }

    function test_requeueingForgetsTheEarlierSigners() public {
        v.queue(0, REQ, 95, URI, RESP, TAG, _sigs(pk[0], pk[1], forged));
        vm.prank(att[2]);
        v.veto(0, "forged");
        v.queue(0, REQ, 15, URI, RESP, TAG, _sigs(pk[0], pk[2], genuine));
        vm.warp(block.timestamp + DELAY);
        bytes memory c3 = _confirm(pk[2], genuine);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.ConfirmerSignedTheQueue.selector, att[2]));
        v.settle(0, REQ, 15, URI, RESP, TAG, c3);
        assertTrue(v.settle(0, REQ, 15, URI, RESP, TAG, _confirm(pk[1], genuine)));
    }

    function test_vetoOnlyByAnAttestorUntilSettled() public {
        _queue(0, REQ, 15, URI, TAG);
        vm.expectRevert(CardCheckValidator.NotAttestor.selector);
        v.veto(0, "no");
        vm.prank(att[2]);
        vm.expectRevert(CardCheckValidator.NotQueued.selector);
        v.veto(1, "nothing there");
        vm.warp(block.timestamp + DELAY);
        _settle(0, REQ, 15, URI, TAG);
        vm.prank(att[2]);
        vm.expectRevert(CardCheckValidator.NotQueued.selector);
        v.veto(0, "settled already");
    }

    function test_aQueuedOrderCannotBeReplaced() public {
        _queue(0, REQ, 15, URI, TAG);
        bytes[] memory s = _sigs(pk[1], pk[2], forged);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.OutOfOrder.selector, uint64(1)));
        v.queue(0, REQ, 95, URI, RESP, TAG, s);
    }

    function test_highSSignaturesAreRefused() public {
        bytes32 d = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.attestation(forged)));
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(pk[0], d);
        uint256 n = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141;
        bytes[] memory sigs = new bytes[](2);
        sigs[0] = abi.encodePacked(r, bytes32(n - uint256(s)), vv == 27 ? uint8(28) : uint8(27));
        sigs[1] = _sig(pk[1], forged);
        vm.expectRevert(CardCheckValidator.BadSignature.selector);
        v.queue(0, REQ, 95, URI, RESP, TAG, sigs);
    }
}
