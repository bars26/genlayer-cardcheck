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

contract CardCheckValidatorTest is Test {
    MiniValidationRegistry reg;
    CardCheckValidator v;
    address relayer = address(0xBEEF);
    bytes32 constant REQ = bytes32(uint256(0xabababababababababababababababababababababababababababababababab));
    bytes32 constant RESP = bytes32(uint256(0xcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd));
    string constant URI = "data:application/json;base64,eyJhIjoxfQ==";
    string constant TAG = "cardcheck-v1";

    function setUp() public {
        reg = new MiniValidationRegistry();
        v = new CardCheckValidator(reg, relayer, "");
        reg.open(address(v), 56, REQ);
    }

    function _apply(uint64 seq, bytes32 req, uint8 response) internal returns (bool) {
        vm.prank(relayer);
        return v.applyOrder(seq, req, response, URI, RESP, TAG);
    }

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

    function test_appliesAResponseToTheRegistry() public {
        assertTrue(_apply(0, REQ, 85));
        (address validator, uint256 agentId, uint8 response, bytes32 rh, bytes32 tag,) =
            reg.getValidationStatus(REQ);
        assertEq(validator, address(v));
        assertEq(agentId, 56);
        assertEq(response, 85);
        assertEq(rh, RESP);
        assertEq(tag, bytes32("cardcheck-v1"));
        assertEq(v.tagWord(TAG), bytes32("cardcheck-v1"));
        assertEq(v.nextSeq(), 1);
        assertEq(v.lastSeqOf(REQ), 1);
        assertEq(v.orderHash(0), sha256(bytes(v.canonical(0, REQ, 85, keccak256(bytes(URI)), RESP, TAG))));
        assertEq(bytes(v.refused(0)).length, 0);
    }

    function test_aLaterOrderUpdatesTheResponse() public {
        _apply(0, REQ, 100);
        _apply(1, REQ, 0);
        (,, uint8 response,,,) = reg.getValidationStatus(REQ);
        assertEq(response, 0);
        assertEq(v.lastSeqOf(REQ), 2);
    }

    function test_onlyTheRelayer() public {
        vm.expectRevert(CardCheckValidator.NotRelayer.selector);
        v.applyOrder(0, REQ, 85, URI, RESP, TAG);
    }

    function test_ordersInSequenceOnly() public {
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.OutOfOrder.selector, uint64(0)));
        v.applyOrder(1, REQ, 85, URI, RESP, TAG);
        _apply(0, REQ, 85);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(CardCheckValidator.OutOfOrder.selector, uint64(1)));
        v.applyOrder(0, REQ, 85, URI, RESP, TAG);
    }

    function test_refusesARequestForAnotherValidator() public {
        bytes32 other = keccak256("other");
        reg.open(address(0x1234), 7, other);
        assertFalse(_apply(0, other, 100));
        assertEq(v.refused(0), "the request names another validator");
        assertEq(v.nextSeq(), 1);
        assertTrue(_apply(1, REQ, 100)); // the sequence moved on
    }

    function test_refusesAnUnknownRequest() public {
        assertFalse(_apply(0, keccak256("nope"), 100));
        assertEq(v.refused(0), "no such request in the Validation Registry");
    }

    function test_refusesAResponseOver100() public {
        assertFalse(_apply(0, REQ, 101));
        assertEq(v.refused(0), "response over 100");
        (,,,,, uint256 lastUpdate) = reg.getValidationStatus(REQ);
        assertEq(lastUpdate, 0);
    }

    function test_aRegistryThatRefusesDoesNotStopTheSequence() public {
        reg.breakIt();
        assertFalse(_apply(0, REQ, 50));
        assertEq(v.refused(0), "the Validation Registry refused the response");
        assertEq(v.nextSeq(), 1);
        assertEq(v.lastSeqOf(REQ), 0);
    }

    function test_refusesATagOver32Bytes() public {
        vm.prank(relayer);
        assertFalse(v.applyOrder(0, REQ, 50, URI, RESP, "a-tag-that-is-longer-than-32-bytes"));
        assertEq(v.refused(0), "tag over 32 bytes");
    }

    function test_setGateOnceByTheRelayer() public {
        vm.expectRevert(CardCheckValidator.NotRelayer.selector);
        v.setGate("0x1");
        vm.prank(relayer);
        v.setGate("0xCardCheck");
        assertEq(v.gate(), "0xCardCheck");
        vm.prank(relayer);
        vm.expectRevert(CardCheckValidator.GateAlreadySet.selector);
        v.setGate("0x2");
    }

    function test_hashCommitsToTheUriAsSent() public {
        _apply(0, REQ, 85);
        vm.prank(relayer);
        v.applyOrder(1, REQ, 85, "data:application/json;base64,eyJhIjoyfQ==", RESP, TAG);
        assertTrue(v.orderHash(0) != v.orderHash(1));
    }
}
