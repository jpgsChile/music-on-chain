// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MOCAtomicPurchase} from "../src/purchase/MOCAtomicPurchase.sol";
import {ECDSA} from "../src/purchase/vendor/ECDSA.sol";
import {MockUSDC} from "../src/mocks/MockUSDC.sol";
import {Hevm, HevmLog, VM} from "./helpers/Hevm.sol";

contract EcdsaHarness {
    function recover(bytes32 hash, bytes memory signature) external pure returns (address) {
        return ECDSA.recover(hash, signature);
    }

    function recoverCompact(bytes32 hash, bytes32 r, bytes32 vs) external pure returns (address) {
        return ECDSA.recover(hash, r, vs);
    }

    function recoverParts(bytes32 hash, uint8 v, bytes32 r, bytes32 s) external pure returns (address) {
        return ECDSA.recover(hash, v, r, s);
    }
}

/// @dev Pulls the gross amount and keeps one unit. Used only by the local suite.
contract FeeOnTransferToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount - 1;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount - 1;
        return true;
    }
}

/// @dev The pull is exact. The outbound credit keeps one unit, so the recipient is short.
contract OutboundFeeToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount - 1;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// @dev Moves the exact amount and returns no data.
contract NoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

/// @dev Returns false and does not move value.
contract FalseReturnToken {
    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        return false;
    }

    function balanceOf(address) external pure returns (uint256) {
        return 0;
    }
}

/// @dev Moves value, but balanceOf always reports zero so the delta cannot be checked.
contract LyingBalanceToken {
    mapping(address => uint256) internal _balance;
    mapping(address => mapping(address => uint256)) public allowance;

    function balanceOf(address) external pure returns (uint256) {
        return 0;
    }

    function mint(address to, uint256 amount) external {
        _balance[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _balance[msg.sender] -= amount;
        _balance[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        _balance[from] -= amount;
        _balance[to] += amount;
        return true;
    }
}

/// @dev transferFrom always reverts. transfer returns false without moving value.
contract HostileToken {
    function transferFrom(address, address, uint256) external pure returns (bool) {
        revert("HOSTILE_PULL");
    }

    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }

    function balanceOf(address) external pure returns (uint256) {
        return 0;
    }
}

/// @dev On the first pull, calls purchase again. The inner call must fail.
contract ReenteringToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    MOCAtomicPurchase public purchase;
    bytes public payload;
    uint256 public attempts;

    function arm(MOCAtomicPurchase purchase_, bytes calldata payload_) external {
        purchase = purchase_;
        payload = payload_;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        attempts++;
        if (attempts == 1) {
            (bool ok,) = address(purchase).call(payload);
            require(!ok, "reenter");
        }
        return true;
    }
}

/// @dev Pays every recipient except one, which reverts.
contract SelectiveToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address public blocked;

    function setBlocked(address account) external {
        blocked = account;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        if (to == blocked) revert("BLOCKED_RECIPIENT");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract SlotWriter {
    mapping(bytes32 => bool) public consumed;

    function write(bytes32 orderId) external {
        consumed[orderId] = true;
    }
}

contract MOCAtomicPurchaseTest {
    uint256 internal constant SIGNER_KEY = 1;
    uint256 internal constant PAYER_KEY = 2;
    uint256 internal constant OTHER_KEY = 3;
    uint256 internal constant GROSS = 1_000_000;
    uint256 internal constant SECP256K1_N =
        0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    MockUSDC internal usdc;
    MOCAtomicPurchase internal purchase;
    uint256 internal signatureGas;
    uint256 internal storageGas;
    uint256 internal pullGas;
    uint256 internal pushGas;
    address internal signer;
    address internal payer;
    address internal other;
    uint256 internal expiresAt;

    event GasSample(
        uint256 recipients,
        uint256 executionGas,
        uint256 signatureGas,
        uint256 storageGas,
        uint256 transferGas
    );

    function setUp() public {
        VM.warp(1_700_000_000);
        expiresAt = block.timestamp + 1 days;
        usdc = new MockUSDC();
        signer = VM.addr(SIGNER_KEY);
        payer = VM.addr(PAYER_KEY);
        other = VM.addr(OTHER_KEY);
        purchase = new MOCAtomicPurchase(address(usdc), signer);
        usdc.mint(payer, 100_000_000_000);
        VM.prank(payer);
        usdc.approve(address(purchase), type(uint256).max);
    }

    function test_validOneRecipient() public {
        _buy(1, keccak256("order-1"));
    }

    function test_validFourRecipients() public {
        _buy(4, keccak256("order-4"));
    }

    function test_validEightRecipients() public {
        _buy(8, keccak256("order-8"));
    }

    function test_validSixteenRecipients() public {
        _buy(16, keccak256("order-16"));
    }

    function test_exactSplit() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(4, GROSS);
        uint256 sum;
        for (uint256 i = 0; i < rows.length; i++) {
            sum += rows[i].amount;
        }
        require(sum == GROSS, "sum");
        _execute(rows, _auth(keccak256("exact"), rows), SIGNER_KEY, purchase);
        for (uint256 i = 0; i < rows.length; i++) {
            require(usdc.balanceOf(rows[i].account) == rows[i].amount, "paid");
        }
        require(usdc.balanceOf(address(purchase)) == 0, "retained");
    }

    function test_revertIfRecipientFails() public {
        SelectiveToken token = new SelectiveToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        token.setBlocked(rows[1].account);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("blocked"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(bytes("BLOCKED_RECIPIENT"));
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
        require(token.balanceOf(payer) == GROSS, "payer");
        require(token.balanceOf(rows[0].account) == 0, "partial");
    }

    function test_revertIfTransferFromFails() public {
        HostileToken token = new HostileToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("hostile"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(bytes("HOSTILE_PULL"));
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
    }

    function test_insufficientAllowance() public {
        VM.prank(payer);
        usdc.approve(address(purchase), GROSS - 1);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("allowance"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(bytes("ALLOWANCE"));
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_insufficientBalance() public {
        address broke = VM.addr(4);
        VM.prank(broke);
        usdc.approve(address(purchase), GROSS);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("broke"), rows);
        auth.payer = broke;
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(broke);
        VM.expectRevert(bytes("BALANCE"));
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_duplicateOrder() public {
        bytes32 orderId = keccak256("dup");
        _buy(1, orderId);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(orderId, rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.AlreadyConsumed.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_invalidSignature() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("bad-sig"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        purchase.purchase(auth, rows, v, bytes32(uint256(r) ^ 1), s);
    }

    function test_malleableSignature() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("malleable"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        bytes32 highS = bytes32(SECP256K1_N - uint256(s));
        uint8 flipped = v == 27 ? 28 : 27;
        VM.prank(payer);
        VM.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureS.selector, highS));
        purchase.purchase(auth, rows, flipped, r, highS);
    }

    function test_expiredSignature() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("expired"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.warp(auth.expiresAt + 1);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.Expired.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_wrongPayer() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("payer"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(other);
        VM.expectRevert(MOCAtomicPurchase.WrongPayer.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_wrongToken() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("token"), rows);
        auth.token = address(0xBEEF);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.WrongToken.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_wrongContract() public {
        MOCAtomicPurchase otherContract = new MOCAtomicPurchase(address(usdc), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("contract"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        usdc.approve(address(otherContract), GROSS);
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        otherContract.purchase(auth, rows, v, r, s);
    }

    function test_wrongChainId() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("chain"), rows);
        bytes32 foreign = keccak256(
            abi.encode(
                purchase.EIP712_DOMAIN_TYPEHASH(),
                keccak256(bytes(purchase.NAME())),
                keccak256(bytes(purchase.VERSION())),
                block.chainid + 1,
                address(purchase)
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = _signWithDomain(foreign, auth);
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_alteredSnapshot() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("snap"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        auth.snapshotHash = keccak256("changed");
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_alteredRecipientList() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("list"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        rows[0].amount -= 1;
        rows[1].amount += 1;
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.BadRecipientsHash.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_duplicateRecipients() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        rows[1].account = rows[0].account;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("duplicate"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.DuplicateRecipient.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_unsortedRecipients() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        MOCAtomicPurchase.Recipient memory first = rows[0];
        rows[0] = rows[1];
        rows[1] = first;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("order"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.UnorderedRecipients.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_zeroRecipient() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        rows[0].account = address(0);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("zero-account"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.ZeroRecipient.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_zeroAmount() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        rows[0].amount = 0;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("zero-amount"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.ZeroAmount.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_sumBelowGross() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        rows[0].amount = GROSS - 1;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("below"), rows);
        auth.grossAmount = GROSS;
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.SumMismatch.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_sumAboveGross() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        rows[0].amount = GROSS + 1;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("above"), rows);
        auth.grossAmount = GROSS;
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.SumMismatch.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_moreThanSixteenRecipients() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(17, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("seventeen"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.TooManyRecipients.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_reentrancyDoesNotPayTwice() public {
        ReenteringToken token = new ReenteringToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("reenter"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        token.arm(local, abi.encodeCall(MOCAtomicPurchase.purchase, (auth, rows, v, r, s)));
        VM.prank(payer);
        local.purchase(auth, rows, v, r, s);
        require(token.attempts() == 1, "attempts");
        require(local.consumed(auth.orderId), "consumed");
        require(token.balanceOf(rows[0].account) == GROSS, "once");
        require(token.balanceOf(address(local)) == 0, "retained");
    }

    function test_outboundFeeDoesNotUnderpay() public {
        OutboundFeeToken token = new OutboundFeeToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("outbound-fee"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.BalanceInvariant.selector);
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
        require(token.balanceOf(rows[0].account) == 0, "unpaid");
        require(token.balanceOf(payer) == GROSS, "payer");
    }

    function test_noReturnDataSucceeds() public {
        NoReturnToken token = new NoReturnToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("no-return"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        local.purchase(auth, rows, v, r, s);
        require(token.balanceOf(address(local)) == 0, "retained");
        require(token.balanceOf(rows[0].account) == rows[0].amount, "first");
        require(token.balanceOf(rows[1].account) == rows[1].amount, "second");
    }

    function test_falseReturnReverts() public {
        FalseReturnToken token = new FalseReturnToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("false-return"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.TransferFailed.selector);
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
    }

    function test_lyingBalanceReverts() public {
        LyingBalanceToken token = new LyingBalanceToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("lying"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.BalanceInvariant.selector);
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
    }

    function test_adversarialFeeOnTransfer() public {
        FeeOnTransferToken token = new FeeOnTransferToken();
        MOCAtomicPurchase local = new MOCAtomicPurchase(address(token), signer);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        token.mint(payer, GROSS);
        VM.prank(payer);
        token.approve(address(local), GROSS);
        MOCAtomicPurchase.Authorization memory auth = _authFor(local, keccak256("fee"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(local, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.BalanceInvariant.selector);
        local.purchase(auth, rows, v, r, s);
        require(local.consumed(auth.orderId) == false, "consumed");
    }

    function test_priorDirectTransferIsNotSpent() public {
        address donor = VM.addr(5);
        usdc.mint(donor, 50);
        VM.prank(donor);
        usdc.transfer(address(purchase), 50);
        uint256 before = usdc.balanceOf(address(purchase));
        _buy(1, keccak256("donated"));
        require(usdc.balanceOf(address(purchase)) == before, "donation stays");
        require(before == 50, "donated");
    }

    function test_validPurchaseRetainsNothing() public {
        uint256 opening = usdc.balanceOf(address(purchase));
        _buy(4, keccak256("retain"));
        require(usdc.balanceOf(address(purchase)) == opening, "balance");
    }

    function test_eventEmittedOnce() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("event"), rows);
        VM.recordLogs();
        _execute(rows, auth, SIGNER_KEY, purchase);
        HevmLog[] memory logs = VM.getRecordedLogs();
        uint256 matches;
        bytes32 topic = keccak256(
            "AtomicPurchaseExecuted(bytes32,bytes32,address,address,uint256,bytes32,uint32,bytes32)"
        );
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter == address(purchase) && logs[i].topics[0] == topic) matches++;
        }
        require(matches == 1, "event");
    }

    function test_revertDoesNotPersistEvent() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("no-event"), rows);
        VM.prank(payer);
        usdc.approve(address(purchase), 0);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.recordLogs();
        VM.prank(payer);
        VM.expectRevert(bytes("ALLOWANCE"));
        purchase.purchase(auth, rows, v, r, s);
        HevmLog[] memory logs = VM.getRecordedLogs();
        bytes32 topic = keccak256(
            "AtomicPurchaseExecuted(bytes32,bytes32,address,address,uint256,bytes32,uint32,bytes32)"
        );
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics.length > 0 && logs[i].topics[0] == topic) {
                require(false, "event persisted");
            }
        }
        require(purchase.consumed(auth.orderId) == false, "consumed");
    }

    function test_retryAfterRevertSucceeds() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("retry"), rows);
        VM.prank(payer);
        usdc.approve(address(purchase), 0);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(bytes("ALLOWANCE"));
        purchase.purchase(auth, rows, v, r, s);
        VM.prank(payer);
        usdc.approve(address(purchase), GROSS);
        VM.prank(payer);
        purchase.purchase(auth, rows, v, r, s);
        require(purchase.consumed(auth.orderId), "consumed");
        require(usdc.balanceOf(rows[0].account) == GROSS, "paid");
    }

    function test_signatureForAnotherInstanceFails() public {
        test_wrongContract();
    }

    function test_sequentialAttemptsOnSameOrder() public {
        bytes32 orderId = keccak256("sequential");
        _buy(2, orderId);
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(orderId, rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.AlreadyConsumed.selector);
        purchase.purchase(auth, rows, v, r, s);
        VM.prank(payer);
        VM.expectRevert(MOCAtomicPurchase.AlreadyConsumed.selector);
        purchase.purchase(auth, rows, v, r, s);
    }

    function test_constructorRejectsZeroToken() public {
        VM.expectRevert(MOCAtomicPurchase.ZeroAddress.selector);
        new MOCAtomicPurchase(address(0), signer);
    }

    function test_constructorRejectsZeroSigner() public {
        VM.expectRevert(MOCAtomicPurchase.ZeroAddress.selector);
        new MOCAtomicPurchase(address(usdc), address(0));
    }

    function test_expiryBoundaryStillValid() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("boundary"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.warp(auth.expiresAt);
        VM.prank(payer);
        purchase.purchase(auth, rows, v, r, s);
        require(purchase.consumed(auth.orderId), "consumed");
    }

    function test_sumOverflowReverts() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(2, GROSS);
        rows[0].amount = type(uint256).max;
        rows[1].amount = 1;
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("overflow"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.prank(payer);
        VM.expectRevert();
        purchase.purchase(auth, rows, v, r, s);
        require(purchase.consumed(auth.orderId) == false, "consumed");
    }

    function test_ecdsaAcceptsCanonical65ByteSignature() public {
        bytes32 hash = keccak256("ecdsa-65");
        (uint8 v, bytes32 r, bytes32 s) = VM.sign(SIGNER_KEY, hash);
        bytes memory signature = abi.encodePacked(r, s, v);
        require(signature.length == 65, "len");
        require(new EcdsaHarness().recover(hash, signature) == signer, "recovered");
    }

    function test_ecdsaRejectsShortAndLongSignatures() public {
        EcdsaHarness harness = new EcdsaHarness();
        bytes32 hash = keccak256("ecdsa-len");
        VM.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureLength.selector, 64));
        harness.recover(hash, new bytes(64));
        VM.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureLength.selector, 66));
        harness.recover(hash, new bytes(66));
    }

    function test_ecdsaCompactSignatureRecoversWhenSIsLow() public {
        bytes32 hash = keccak256("ecdsa-compact");
        (uint8 v, bytes32 r, bytes32 s) = VM.sign(SIGNER_KEY, hash);
        bytes32 vs = bytes32(uint256(s) | (uint256(v - 27) << 255));
        require(new EcdsaHarness().recoverCompact(hash, r, vs) == signer, "compact");
    }

    function test_purchaseRejectsNonCanonicalV() public {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("bad-v"), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        uint8 aliasV = v - 27;
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        purchase.purchase(auth, rows, aliasV, r, s);
        VM.prank(payer);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        purchase.purchase(auth, rows, 29, r, s);
        require(purchase.consumed(auth.orderId) == false, "consumed");
    }

    function test_libraryRejectsNonCanonicalV() public {
        EcdsaHarness harness = new EcdsaHarness();
        bytes32 hash = keccak256("ecdsa-v");
        (uint8 v, bytes32 r, bytes32 s) = VM.sign(SIGNER_KEY, hash);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        harness.recoverParts(hash, v - 27, r, s);
        VM.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        harness.recoverParts(hash, 29, r, s);
        require(harness.recoverParts(hash, v, r, s) == signer, "canonical");
    }

    function test_deployedDomainMatchesFormula() public view {
        require(
            purchase.domainSeparator() == purchase.computeDomainSeparator(block.chainid, address(purchase)),
            "domain"
        );
    }

    function test_gasMeasurements() public {
        signatureGas = _measureSignature();
        storageGas = _measureStorage();
        pullGas = _measureTransferFrom();
        pushGas = _measureTransfer();
        _sample(1);
        _sample(4);
        _sample(8);
        _sample(16);
    }

    function _sample(uint256 count) private {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(count, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256(abi.encode("gas", count)), rows);
        (uint8 v, bytes32 r, bytes32 s) = _sign(purchase, auth);
        VM.startPrank(payer);
        uint256 before = gasleft();
        purchase.purchase(auth, rows, v, r, s);
        uint256 used = before - gasleft();
        VM.stopPrank();
        emit GasSample(count, used, signatureGas, storageGas, pullGas + pushGas * count);
    }

    function _measureSignature() private view returns (uint256) {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(1, GROSS);
        MOCAtomicPurchase.Authorization memory auth = _auth(keccak256("sig-gas"), rows);
        bytes32 digest = _digest(purchase.domainSeparator(), auth);
        (uint8 v, bytes32 r, bytes32 s) = VM.sign(SIGNER_KEY, digest);
        uint256 before = gasleft();
        address recovered = ECDSA.recover(digest, v, r, s);
        uint256 used = before - gasleft();
        require(recovered == signer, "signer");
        return used;
    }

    function _measureStorage() private returns (uint256) {
        SlotWriter writer = new SlotWriter();
        uint256 before = gasleft();
        writer.write(keccak256("slot"));
        return before - gasleft();
    }

    function _measureTransferFrom() private returns (uint256) {
        usdc.mint(address(this), 1);
        usdc.approve(address(this), 1);
        uint256 before = gasleft();
        usdc.transferFrom(address(this), address(0xBEEF), 1);
        return before - gasleft();
    }

    function _measureTransfer() private returns (uint256) {
        usdc.mint(address(this), 1);
        uint256 before = gasleft();
        usdc.transfer(address(0x1234), 1);
        return before - gasleft();
    }

    function _buy(uint256 count, bytes32 orderId) private {
        MOCAtomicPurchase.Recipient[] memory rows = _lines(count, GROSS);
        _execute(rows, _auth(orderId, rows), SIGNER_KEY, purchase);
    }

    function _execute(
        MOCAtomicPurchase.Recipient[] memory rows,
        MOCAtomicPurchase.Authorization memory auth,
        uint256 key,
        MOCAtomicPurchase target
    ) private {
        (uint8 v, bytes32 r, bytes32 s) = _signWithKey(target, auth, key);
        uint256 payerBefore = usdc.balanceOf(auth.payer);
        uint256 contractBefore = usdc.balanceOf(address(target));
        VM.prank(auth.payer);
        target.purchase(auth, rows, v, r, s);
        require(target.consumed(auth.orderId), "consumed");
        require(usdc.balanceOf(auth.payer) == payerBefore - auth.grossAmount, "payer");
        require(usdc.balanceOf(address(target)) == contractBefore, "contract");
    }

    function _lines(uint256 count, uint256 gross)
        private
        pure
        returns (MOCAtomicPurchase.Recipient[] memory rows)
    {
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

    function _auth(bytes32 orderId, MOCAtomicPurchase.Recipient[] memory rows)
        private
        view
        returns (MOCAtomicPurchase.Authorization memory)
    {
        return _authFor(purchase, orderId, rows);
    }

    function _authFor(
        MOCAtomicPurchase target,
        bytes32 orderId,
        MOCAtomicPurchase.Recipient[] memory rows
    ) private view returns (MOCAtomicPurchase.Authorization memory) {
        return MOCAtomicPurchase.Authorization({
            orderId: orderId,
            snapshotHash: keccak256("snapshot"),
            payer: payer,
            token: target.token(),
            grossAmount: GROSS,
            expiresAt: expiresAt,
            recipientsHash: target.hashRecipients(rows),
            policyVersion: 2,
            policyIdHash: keccak256("moc-product-fee-v2")
        });
    }

    function _sign(MOCAtomicPurchase target, MOCAtomicPurchase.Authorization memory auth)
        private
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        return _signWithKey(target, auth, SIGNER_KEY);
    }

    function _signWithKey(
        MOCAtomicPurchase target,
        MOCAtomicPurchase.Authorization memory auth,
        uint256 key
    ) private view returns (uint8 v, bytes32 r, bytes32 s) {
        return VM.sign(key, _digest(target.domainSeparator(), auth));
    }

    function _signWithDomain(bytes32 domain, MOCAtomicPurchase.Authorization memory auth)
        private
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        return VM.sign(SIGNER_KEY, _digest(domain, auth));
    }

    function _digest(bytes32 domain, MOCAtomicPurchase.Authorization memory auth) private view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                purchase.PURCHASE_TYPEHASH(),
                auth.orderId,
                auth.snapshotHash,
                auth.payer,
                auth.token,
                auth.grossAmount,
                auth.expiresAt,
                auth.recipientsHash,
                auth.policyVersion,
                auth.policyIdHash
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

}
