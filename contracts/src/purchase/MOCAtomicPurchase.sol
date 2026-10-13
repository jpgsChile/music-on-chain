// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "./vendor/ECDSA.sol";

/// @title MOCAtomicPurchase
/// @notice Immutable atomic USDC purchase. The token and the signer are fixed.
///         There is no proxy, pause, sweep, or withdrawal. A purchase pulls the
///         gross amount and pays every line, or the whole transaction reverts.
/// @dev The token address is a constructor argument. No USDC address is hardcoded.
contract MOCAtomicPurchase {
    string public constant NAME = "Music On Chain Atomic Purchase";
    string public constant VERSION = "1";
    uint256 public constant MAX_RECIPIENTS = 16;

    bytes32 public constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant PURCHASE_TYPEHASH = keccak256(
        "PurchaseAuthorization(bytes32 orderId,bytes32 snapshotHash,address payer,address token,uint256 grossAmount,uint256 expiresAt,bytes32 recipientsHash,uint32 policyVersion,bytes32 policyIdHash)"
    );
    bytes32 public constant RECIPIENT_TYPEHASH = keccak256("Recipient(address account,uint256 amount)");

    address public immutable token;
    address public immutable signer;
    bytes32 public immutable domainSeparator;

    mapping(bytes32 orderId => bool consumed) public consumed;

    uint256 private _locked = 1;

    struct Recipient {
        address account;
        uint256 amount;
    }

    struct Authorization {
        bytes32 orderId;
        bytes32 snapshotHash;
        address payer;
        address token;
        uint256 grossAmount;
        uint256 expiresAt;
        bytes32 recipientsHash;
        uint32 policyVersion;
        bytes32 policyIdHash;
    }

    event AtomicPurchaseExecuted(
        bytes32 indexed orderId,
        bytes32 snapshotHash,
        address indexed payer,
        address indexed token,
        uint256 grossAmount,
        bytes32 recipientsHash,
        uint32 policyVersion,
        bytes32 policyIdHash
    );

    error ZeroAddress();
    error InvalidOrder();
    error Expired();
    error AlreadyConsumed();
    error WrongPayer();
    error WrongToken();
    error NoRecipients();
    error TooManyRecipients();
    error ZeroRecipient();
    error ForbiddenRecipient();
    error DuplicateRecipient();
    error UnorderedRecipients();
    error ZeroAmount();
    error SumMismatch();
    error BadRecipientsHash();
    error TransferFailed();
    error BalanceInvariant();
    error Reentrancy();

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address token_, address signer_) {
        if (token_ == address(0) || signer_ == address(0)) revert ZeroAddress();
        token = token_;
        signer = signer_;
        domainSeparator = _domainSeparator(block.chainid, address(this));
    }

    /// @notice EIP-712 struct hash. Exposed so an off-chain encoder can be compared byte for byte.
    function structHash(Authorization calldata auth) external pure returns (bytes32) {
        return _structHash(auth);
    }

    /// @notice Digest this deployment would verify. It uses the constructor domain separator.
    function authorizationDigest(Authorization calldata auth) external view returns (bytes32) {
        return _authorizationDigest(auth);
    }

    /// @notice Domain separator for an explicit chain and contract. `purchase` does not take a chain id.
    function computeDomainSeparator(uint256 chainId, address verifyingContract) external pure returns (bytes32) {
        return _domainSeparator(chainId, verifyingContract);
    }

    /// @notice Digest for an explicit chain and contract. Used to compare encodings without a second deployment.
    function computeDigest(uint256 chainId, address verifyingContract, Authorization calldata auth)
        external
        pure
        returns (bytes32)
    {
        return _digestWith(_domainSeparator(chainId, verifyingContract), auth);
    }

    /// @notice Canonical EIP-712 hash of a recipient list. The list must already be strictly ordered.
    function hashRecipients(Recipient[] calldata rows) public pure returns (bytes32) {
        bytes32[] memory encoded = new bytes32[](rows.length);
        for (uint256 i = 0; i < rows.length; i++) {
            encoded[i] = keccak256(abi.encode(RECIPIENT_TYPEHASH, rows[i].account, rows[i].amount));
        }
        return keccak256(abi.encodePacked(encoded));
    }

    function purchase(
        Authorization calldata auth,
        Recipient[] calldata recipients,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        if (auth.orderId == bytes32(0)) revert InvalidOrder();
        if (block.timestamp > auth.expiresAt) revert Expired();
        if (auth.payer != msg.sender) revert WrongPayer();
        if (auth.token != token) revert WrongToken();
        if (consumed[auth.orderId]) revert AlreadyConsumed();

        bytes32 listed = _validateRecipients(recipients, auth.grossAmount);
        if (listed != auth.recipientsHash) revert BadRecipientsHash();

        if (v != 27 && v != 28) revert ECDSA.ECDSAInvalidSignature();
        address recovered = ECDSA.recover(_authorizationDigest(auth), v, r, s);
        if (recovered != signer) revert ECDSA.ECDSAInvalidSignature();

        consumed[auth.orderId] = true;

        uint256 opening = _balanceOf(address(this));
        _pull(msg.sender, auth.grossAmount, opening);
        for (uint256 i = 0; i < recipients.length; i++) {
            _pay(recipients[i].account, recipients[i].amount);
        }
        if (_balanceOf(address(this)) != opening) revert BalanceInvariant();

        _emitExecuted(auth);
    }

    function _emitExecuted(Authorization calldata auth) private {
        emit AtomicPurchaseExecuted(
            auth.orderId,
            auth.snapshotHash,
            auth.payer,
            token,
            auth.grossAmount,
            auth.recipientsHash,
            auth.policyVersion,
            auth.policyIdHash
        );
    }

    function _domainSeparator(uint256 chainId, address verifyingContract) private pure returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes(NAME)),
                keccak256(bytes(VERSION)),
                chainId,
                verifyingContract
            )
        );
    }

    function _authorizationDigest(Authorization calldata auth) private view returns (bytes32) {
        return _digestWith(domainSeparator, auth);
    }

    function _digestWith(bytes32 separator, Authorization calldata auth) private pure returns (bytes32 digest) {
        bytes32 hashed = _structHash(auth);
        assembly {
            let ptr := mload(0x40)
            mstore(ptr, hex"1901")
            mstore(add(ptr, 0x02), separator)
            mstore(add(ptr, 0x22), hashed)
            digest := keccak256(ptr, 0x42)
        }
    }

    function _pull(address from, uint256 amount, uint256 opening) private {
        uint256 payerBefore = _balanceOf(from);
        _safeTransferFrom(from, address(this), amount);
        if (_balanceOf(address(this)) != opening + amount) revert BalanceInvariant();
        if (_balanceOf(from) != payerBefore - amount) revert BalanceInvariant();
    }

    function _pay(address account, uint256 amount) private {
        uint256 mid = _balanceOf(address(this));
        uint256 creditedBefore = _balanceOf(account);
        _safeTransfer(account, amount);
        if (_balanceOf(address(this)) != mid - amount) revert BalanceInvariant();
        if (_balanceOf(account) != creditedBefore + amount) revert BalanceInvariant();
    }

    /// @dev Equals keccak256(abi.encode(PURCHASE_TYPEHASH, auth...)). Split out of the
    ///      outer call so the legacy optimizer does not run out of stack slots.
    function _structHash(Authorization calldata auth) private pure returns (bytes32 hash) {
        bytes32 typehash = PURCHASE_TYPEHASH;
        assembly {
            let ptr := mload(0x40)
            mstore(ptr, typehash)
            calldatacopy(add(ptr, 0x20), auth, 0x120)
            hash := keccak256(ptr, 0x140)
        }
    }

    function _validateRecipients(Recipient[] calldata rows, uint256 gross)
        private
        view
        returns (bytes32)
    {
        uint256 count = rows.length;
        if (count == 0) revert NoRecipients();
        if (count > MAX_RECIPIENTS) revert TooManyRecipients();
        uint256 sum;
        address previous;
        for (uint256 i = 0; i < count; i++) {
            address account = rows[i].account;
            uint256 amount = rows[i].amount;
            if (account == address(0)) revert ZeroRecipient();
            if (account == address(this)) revert ForbiddenRecipient();
            if (amount == 0) revert ZeroAmount();
            if (i > 0) {
                if (account == previous) revert DuplicateRecipient();
                if (account < previous) revert UnorderedRecipients();
            }
            previous = account;
            sum += amount;
        }
        if (sum != gross) revert SumMismatch();
        return hashRecipients(rows);
    }

    function _balanceOf(address account) private view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSelector(0x70a08231, account));
        if (!ok || data.length < 32) revert BalanceInvariant();
        return abi.decode(data, (uint256));
    }

    /// @dev Same success rule as SafeERC20: a revert or an explicit false fails.
    ///      Empty return data is accepted only when the balance delta matches.
    function _safeTransferFrom(address from, address to, uint256 amount) private {
        _callToken(abi.encodeWithSelector(0x23b872dd, from, to, amount));
    }

    function _safeTransfer(address to, uint256 amount) private {
        _callToken(abi.encodeWithSelector(0xa9059cbb, to, amount));
    }

    function _callToken(bytes memory payload) private {
        (bool ok, bytes memory data) = token.call(payload);
        if (!ok) {
            assembly {
                revert(add(data, 0x20), mload(data))
            }
        }
        if (data.length != 0 && !abi.decode(data, (bool))) revert TransferFailed();
    }
}
