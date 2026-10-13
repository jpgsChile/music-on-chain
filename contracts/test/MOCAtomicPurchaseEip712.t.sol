// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MOCAtomicPurchase} from "../src/purchase/MOCAtomicPurchase.sol";
import {ECDSA} from "../src/purchase/vendor/ECDSA.sol";
import {Hevm, VM} from "./helpers/Hevm.sol";

/// @notice Compares the contract encoding with the viem fixture. No network calls.
contract MOCAtomicPurchaseEip712Test {
    function test_typehashesAndSigner() public {
        string memory json = _json();
        MOCAtomicPurchase purchase = new MOCAtomicPurchase(address(1), address(2));
        require(purchase.PURCHASE_TYPEHASH() == _b32(json, ".purchaseTypeHash"), "typehash");
        require(purchase.RECIPIENT_TYPEHASH() == _b32(json, ".recipientTypeHash"), "recipientType");
        require(VM.addr(1) == _addr(json, ".signer"), "signer");
        require(purchase.domainSeparator() == purchase.computeDomainSeparator(block.chainid, address(purchase)), "live");
    }

    function test_oneLineMatchesViem() public {
        _expectCount(1, ".one");
    }

    function test_fourLinesMatchViem() public {
        _expectCount(4, ".four");
    }

    function test_sixteenLinesMatchViem() public {
        _expectCount(16, ".sixteen");
    }

    function test_alteredOrderMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Recipient[] memory swapped = _rows(4, _num(json, ".gross"));
        MOCAtomicPurchase.Recipient memory first = swapped[0];
        swapped[0] = swapped[1];
        swapped[1] = first;
        _expect(json, _chain(json), _verifier(json), _base(json, swapped), ".alteredOrder");
        require(_b32(json, ".alteredOrder.recipientsHash") != _b32(json, ".four.recipientsHash"), "order");
    }

    function test_alteredAmountMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Recipient[] memory priced = _rows(4, _num(json, ".gross"));
        priced[priced.length - 1].amount += 1;
        _expect(json, _chain(json), _verifier(json), _base(json, priced), ".alteredAmount");
        require(_b32(json, ".alteredAmount.recipientsHash") != _b32(json, ".four.recipientsHash"), "amount");
    }

    function test_alteredSnapshotMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Authorization memory auth = _base(json, _rows(4, _num(json, ".gross")));
        auth.snapshotHash = keccak256("changed-snapshot");
        _expect(json, _chain(json), _verifier(json), auth, ".alteredSnapshot");
        require(_b32(json, ".alteredSnapshot.structHash") != _b32(json, ".four.structHash"), "snapshot");
    }

    function test_alteredPolicyVersionMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Authorization memory auth = _base(json, _rows(4, _num(json, ".gross")));
        auth.policyVersion = 1;
        _expect(json, _chain(json), _verifier(json), auth, ".alteredPolicyVersion");
        require(_b32(json, ".alteredPolicyVersion.structHash") != _b32(json, ".four.structHash"), "version");
    }

    function test_alteredPolicyIdHashMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Authorization memory auth = _base(json, _rows(4, _num(json, ".gross")));
        auth.policyIdHash = keccak256("moc-product-fee-v1");
        _expect(json, _chain(json), _verifier(json), auth, ".alteredPolicyIdHash");
        require(_b32(json, ".alteredPolicyIdHash.structHash") != _b32(json, ".four.structHash"), "policy");
    }

    function test_otherChainMatchesViem() public {
        string memory json = _json();
        _expect(json, _chain(json) + 1, _verifier(json), _base(json, _rows(1, _num(json, ".gross"))), ".otherChain");
        require(_b32(json, ".otherChain.domainSeparator") != _b32(json, ".one.domainSeparator"), "chain");
    }

    function test_otherContractMatchesViem() public {
        string memory json = _json();
        _expect(
            json,
            _chain(json),
            address(uint160(0xA12)),
            _base(json, _rows(1, _num(json, ".gross"))),
            ".otherContract"
        );
        require(_b32(json, ".otherContract.domainSeparator") != _b32(json, ".one.domainSeparator"), "contract");
    }

    function test_otherPayerMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Authorization memory auth = _base(json, _rows(1, _num(json, ".gross")));
        auth.payer = address(uint160(0xB2));
        _expect(json, _chain(json), _verifier(json), auth, ".otherPayer");
        require(_b32(json, ".otherPayer.structHash") != _b32(json, ".one.structHash"), "payer");
    }

    function test_otherExpiryMatchesViem() public {
        string memory json = _json();
        MOCAtomicPurchase.Authorization memory auth = _base(json, _rows(1, _num(json, ".gross")));
        auth.expiresAt += 1;
        _expect(json, _chain(json), _verifier(json), auth, ".otherExpiry");
        require(_b32(json, ".otherExpiry.structHash") != _b32(json, ".one.structHash"), "expiry");
    }

    function test_viemSignatureRecoversTestSigner() public view {
        string memory json = _json();
        uint8 v = uint8(_num(json, ".signature.v"));
        require(
            ECDSA.recover(_b32(json, ".one.digest"), v, _b32(json, ".signature.r"), _b32(json, ".signature.s"))
                == _addr(json, ".signer"),
            "recover"
        );
    }

    function _expectCount(uint256 count, string memory key) private {
        string memory json = _json();
        uint256 gross = _num(json, ".gross");
        _expect(json, _chain(json), _verifier(json), _base(json, _rows(count, gross)), key);
    }

    function _expect(
        string memory json,
        uint256 chainId,
        address verifying,
        MOCAtomicPurchase.Authorization memory auth,
        string memory key
    ) private {
        MOCAtomicPurchase purchase = new MOCAtomicPurchase(address(1), address(2));
        require(auth.recipientsHash == _b32(json, string.concat(key, ".recipientsHash")), key);
        require(purchase.structHash(auth) == _b32(json, string.concat(key, ".structHash")), key);
        require(
            purchase.computeDomainSeparator(chainId, verifying) == _b32(json, string.concat(key, ".domainSeparator")),
            key
        );
        require(purchase.computeDigest(chainId, verifying, auth) == _b32(json, string.concat(key, ".digest")), key);
    }

    function _base(string memory json, MOCAtomicPurchase.Recipient[] memory rows)
        private
        pure
        returns (MOCAtomicPurchase.Authorization memory)
    {
        return MOCAtomicPurchase.Authorization({
            orderId: _b32(json, ".orderId"),
            snapshotHash: _b32(json, ".snapshotHash"),
            payer: _addr(json, ".payer"),
            token: _addr(json, ".token"),
            grossAmount: _num(json, ".gross"),
            expiresAt: _num(json, ".expiresAt"),
            recipientsHash: _hash(rows),
            policyVersion: uint32(_num(json, ".policyVersion")),
            policyIdHash: _b32(json, ".policyIdHash")
        });
    }

    function _hash(MOCAtomicPurchase.Recipient[] memory rows) private pure returns (bytes32) {
        bytes32[] memory encoded = new bytes32[](rows.length);
        for (uint256 i = 0; i < rows.length; i++) {
            encoded[i] = keccak256(
                abi.encode(keccak256("Recipient(address account,uint256 amount)"), rows[i].account, rows[i].amount)
            );
        }
        return keccak256(abi.encodePacked(encoded));
    }

    function _rows(uint256 count, uint256 gross) private pure returns (MOCAtomicPurchase.Recipient[] memory rows) {
        rows = new MOCAtomicPurchase.Recipient[](count);
        uint256 each = gross / count;
        uint256 dust = gross - each * count;
        for (uint256 i = 0; i < count; i++) {
            rows[i] = MOCAtomicPurchase.Recipient({
                account: address(uint160(0x1000 + i)),
                amount: each + (i + 1 == count ? dust : 0)
            });
        }
    }

    function _json() private view returns (string memory) {
        return VM.readFile("contracts/test/fixtures/eip712-vectors.json");
    }

    function _chain(string memory json) private pure returns (uint256) {
        return _num(json, ".chainId");
    }

    function _verifier(string memory json) private pure returns (address) {
        return _addr(json, ".verifyingContract");
    }

    function _b32(string memory json, string memory key) private pure returns (bytes32) {
        return VM.parseJsonBytes32(json, key);
    }

    function _addr(string memory json, string memory key) private pure returns (address) {
        return VM.parseJsonAddress(json, key);
    }

    function _num(string memory json, string memory key) private pure returns (uint256) {
        return VM.parseJsonUint(json, key);
    }
}
