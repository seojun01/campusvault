// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {StudentCertificate, Credential} from "./StudentCertificate.sol";

/// 증명서 원본 없이 나중에 폐기·만료를 다시 확인하기 위한 참조.
struct CredRef {
    address issuer;
    uint256 id;
    uint64 expiresAt;
}

/// 학생회비 금고. 임기 1년 동안 Pending → Collecting(14일) → Operating → Dissolved로 움직인다.
contract DuesSafe is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Phase { Pending, Collecting, Operating, Dissolved }

    uint256 public constant FEE = 12_000;
    uint256 public constant REFUND_PERIOD = 14 days;
    uint256 public constant MAX_STAFF = 20;

    IERC20 public immutable token;
    StudentCertificate public immutable cert;
    address public immutable auditor;
    address public immutable residualRecipient;

    address public election;
    bool public granted;
    bool public dissolved;
    uint64 public termEnd;
    uint64 public refundableUntil;

    address public president;
    address public vicePresident;
    address public treasurer; // 부회장 확인 전까지 0
    address public pendingTreasurer;
    mapping(address => CredRef) private _execRef;

    mapping(address => bool) public isStaff;
    mapping(address => CredRef) private _staffRef;
    uint256 public staffCount;

    mapping(address => bool) public paid;
    mapping(address => bytes32) private _payerKey;
    mapping(bytes32 => bool) private _keyUsed;
    uint256 public payerCount;

    event ExecutiveGranted(address president, address vicePresident, uint64 termEnd);
    event TreasurerAppointed(address treasurer);
    event StaffAdded(address staff);
    event StaffRemoved(address staff);
    event Paid(address payer);
    event Refunded(address payer);

    error WrongPhase();
    error NotAllowed();
    error InvalidInput();
    error InvalidCredential();

    constructor(IERC20 token_, StudentCertificate cert_, address auditor_, address residualRecipient_)
        Ownable(msg.sender)
    {
        token = token_;
        cert = cert_;
        auditor = auditor_;
        residualRecipient = residualRecipient_;
    }

    // ───────── 단계 ─────────

    function phase() public view returns (Phase) {
        if (dissolved) return Phase.Dissolved;
        if (!granted) return Phase.Pending;
        if (block.timestamp < refundableUntil) return Phase.Collecting;
        return Phase.Operating;
    }

    modifier inPhase(Phase p) {
        if (phase() != p) revert WrongPhase();
        _;
    }

    // ───────── 집행부·실무진 ─────────

    /// 재선거로 새 Election을 배포하면 바꿔 끼운다. 돈이 없는 Pending에서만 가능하다.
    function setElection(address election_) external onlyOwner inPhase(Phase.Pending) {
        election = election_;
    }

    /// 선거 결과로 회장·부회장에게 권한을 준다. election 미설정이면 단독 테스트용으로 owner가 호출.
    function grantExecutive(
        address president_,
        address vicePresident_,
        CredRef calldata presRef,
        CredRef calldata vpRef,
        uint64 termEnd_
    ) external inPhase(Phase.Pending) {
        if (msg.sender != (election == address(0) ? owner() : election)) revert NotAllowed();
        if (president_ == address(0) || vicePresident_ == address(0) || president_ == vicePresident_) revert InvalidInput();
        if (termEnd_ <= block.timestamp) revert InvalidInput();
        president = president_;
        vicePresident = vicePresident_;
        _execRef[president_] = presRef;
        _execRef[vicePresident_] = vpRef;
        termEnd = termEnd_;
        granted = true;
        refundableUntil = uint64(block.timestamp + REFUND_PERIOD);
        emit ExecutiveGranted(president_, vicePresident_, termEnd_);
    }

    function appointTreasurer(address t, Credential calldata cred, bytes calldata sig) external {
        if (msg.sender != president || t == president || t == vicePresident) revert NotAllowed();
        _execRef[t] = _checkCred(cred, sig, t);
        pendingTreasurer = t;
    }

    function confirmTreasurer() external {
        if (msg.sender != vicePresident || pendingTreasurer == address(0)) revert NotAllowed();
        treasurer = pendingTreasurer;
        pendingTreasurer = address(0);
        emit TreasurerAppointed(treasurer);
    }

    function addStaff(address s, Credential calldata cred, bytes calldata sig) external {
        if (msg.sender != president) revert NotAllowed();
        if (isStaff[s] || staffCount >= MAX_STAFF || s == auditor) revert InvalidInput();
        _staffRef[s] = _checkCred(cred, sig, s);
        isStaff[s] = true;
        staffCount++;
        emit StaffAdded(s);
    }

    function removeStaff(address s) external {
        if (msg.sender != president || !isStaff[s]) revert NotAllowed();
        isStaff[s] = false;
        staffCount--;
        emit StaffRemoved(s);
    }

    /// 회장·부회장·확인된 재정국장 중 증명서가 유효하고 임기 중인 사람.
    function isExecutive(address a) public view returns (bool) {
        if (a == address(0) || block.timestamp >= termEnd) return false;
        if (a != president && a != vicePresident && a != treasurer) return false;
        CredRef storage r = _execRef[a];
        return cert.isValid(r.issuer, r.id, r.expiresAt);
    }

    function _isActiveStaff(address a) internal view returns (bool) {
        if (!isStaff[a] || block.timestamp >= termEnd) return false;
        CredRef storage r = _staffRef[a];
        return cert.isValid(r.issuer, r.id, r.expiresAt);
    }

    function _checkCred(Credential calldata cred, bytes calldata sig, address holder)
        internal
        view
        returns (CredRef memory)
    {
        (bool ok,) = cert.verify(cred, sig, holder);
        if (!ok) revert InvalidCredential();
        return CredRef(cred.issuer, cred.id, cred.expiresAt);
    }

    // ───────── 납부·환불 ─────────

    function pay(Credential calldata cred, bytes calldata sig) external nonReentrant inPhase(Phase.Collecting) {
        (bool ok, bytes32 key) = cert.verify(cred, sig, msg.sender);
        if (!ok) revert InvalidCredential();
        if (paid[msg.sender] || _keyUsed[key]) revert NotAllowed();
        paid[msg.sender] = true;
        _payerKey[msg.sender] = key;
        _keyUsed[key] = true;
        payerCount++;
        token.safeTransferFrom(msg.sender, address(this), FEE);
        emit Paid(msg.sender);
    }

    function claimRefund() external nonReentrant inPhase(Phase.Collecting) {
        if (!paid[msg.sender]) revert NotAllowed();
        paid[msg.sender] = false; // 송금 전에 기록부터 지운다
        _keyUsed[_payerKey[msg.sender]] = false;
        delete _payerKey[msg.sender];
        payerCount--;
        token.safeTransfer(msg.sender, FEE);
        emit Refunded(msg.sender);
    }

    /// Operating부터는 납부가 없으므로 고정된다. 금액 구간의 기준.
    function totalRaised() public view returns (uint256) {
        return payerCount * FEE;
    }
}
