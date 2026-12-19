// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {CardCheckValidator, IValidationRegistry} from "../src/CardCheckValidator.sol";

interface IIdentity {
    function register() external returns (uint256);
}

/// @dev Against ERC-8004's registries as deployed on Base Sepolia. Runs only with BASE_SEPOLIA_RPC set:
///   BASE_SEPOLIA_RPC=https://sepolia.base.org forge test --match-contract Fork
contract CardCheckValidatorForkTest is Test {
    IIdentity constant IDENTITY = IIdentity(0x8004AA63c570c570eBF15376c0dB199918BFe9Fb);
    IValidationRegistry constant VALIDATION = IValidationRegistry(0x8004C269D0A5647E51E121FeB226200ECE932d55);

    function test_answersInTheLiveValidationRegistry() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        address owner = vm.addr(uint256(keccak256("cardcheck fork test owner")));
        address[] memory att = new address[](3);
        for (uint256 i = 0; i < 3; i++) att[i] = vm.addr(_pk(i));
        CardCheckValidator v = new CardCheckValidator(VALIDATION, att, 2, 3600, "");
        vm.prank(owner);
        uint256 agentId = IIdentity(address(IDENTITY)).register();
        bytes32 req = keccak256("cardcheck fork test");
        vm.prank(owner);
        (bool ok,) = address(VALIDATION).call(
            abi.encodeWithSignature("validationRequest(address,uint256,string,bytes32)", address(v), agentId, "data:,{}", req)
        );
        assertTrue(ok);
        _queue(v, 0, req, 85, "data:,{}");
        vm.warp(block.timestamp + 3600);
        assertTrue(_settle(v, 0, req, 85, "data:,{}"));
        _status(req, address(v), agentId);
        (bool ok2, bytes memory out) = address(VALIDATION).staticcall(
            abi.encodeWithSignature("getSummary(uint256,address[],bytes32)", agentId, _one(address(v)), bytes32("cardcheck-v1"))
        );
        assertTrue(ok2);
        (uint64 count, uint8 avg) = abi.decode(out, (uint64, uint8));
        assertEq(count, 1);
        assertEq(avg, 85);
        // A request for another validator is refused and the sequence moves on.
        bytes32 other = keccak256("other");
        vm.prank(owner);
        (ok,) = address(VALIDATION).call(
            abi.encodeWithSignature("validationRequest(address,uint256,string,bytes32)", address(0xBEEF), agentId, "x", other)
        );
        assertTrue(ok);
        _queue(v, 1, other, 10, "x");
        vm.warp(block.timestamp + 3600);
        assertFalse(_settle(v, 1, other, 10, "x"));
        assertEq(v.refused(1), "the request names another validator");
    }

    function _status(bytes32 req, address v, uint256 agentId) internal view {
        (address validator, uint256 id, uint8 response,, bytes32 tag,) = VALIDATION.getValidationStatus(req);
        assertEq(validator, v);
        assertEq(id, agentId);
        assertEq(response, 85);
        assertEq(tag, bytes32("cardcheck-v1"));
    }

    function _pk(uint256 i) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode("cardcheck fork test attestor", i)));
    }

    function _queue(CardCheckValidator v, uint64 seq, bytes32 req, uint8 response, string memory uri) internal {
        bytes32 h = sha256(bytes(v.canonical(seq, req, response, keccak256(bytes(uri)), bytes32(uint256(1)), "cardcheck-v1")));
        bytes32 d = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.attestation(h)));
        bytes[] memory s = new bytes[](2);
        for (uint256 i = 0; i < 2; i++) {
            (uint8 vv, bytes32 r, bytes32 ss) = vm.sign(_pk(i), d);
            s[i] = abi.encodePacked(r, ss, vv);
        }
        v.queue(seq, req, response, uri, bytes32(uint256(1)), "cardcheck-v1", s);
    }

    function _settle(CardCheckValidator v, uint64 seq, bytes32 req, uint8 response, string memory uri)
        internal
        returns (bool)
    {
        bytes memory c = _confirm(v, seq);
        return v.settle(seq, req, response, uri, bytes32(uint256(1)), "cardcheck-v1", c);
    }

    /// The third attestor confirms the queued order.
    function _confirm(CardCheckValidator v, uint64 seq) internal view returns (bytes memory) {
        bytes32 d = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.confirmation(v.orderHash(seq))));
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(_pk(2), d);
        return abi.encodePacked(r, s, vv);
    }

    function _one(address a) internal pure returns (address[] memory r) {
        r = new address[](1);
        r[0] = a;
    }
}
