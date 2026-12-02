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
    enum Tier { Small, Medium, Large }
    enum Status { Proposed, Approved, Timelock, Voting, Frozen, Passed, Executed, Rejected }

    struct Proposal {
        address proposer;
        address to;
        uint256 amount;
        Tier tier;
        Status status;
        bool viaVote; // 납부자 투표를 거쳤거나 거치는 중 (투표 없는 지출 누적에서 빠진다)
        uint64 timelockEnd;
        uint64 voteEnd;
        uint64 executedAt;
        uint32 challenges;
        uint32 votesFor;
        uint32 votesAgainst;
        uint32 round;
        Status frozenFrom;
        uint64 frozenRemaining;
        bytes32 receipt;
        string reason;
    }

    uint256 public constant FEE = 12_000;
    uint256 public constant MAX_STAFF = 20;
    uint256 public constant SMALL_LIMIT = 30_000;
    uint256 public constant WINDOW_SMALL_LIMIT = 60_000;

    /// 기간은 배포 때 정한다: 테스트는 기획서 값(14일·3일·3일·7일·90일), 공개 시연은 짧은 값.
    struct Durations {
        uint64 refund;
        uint64 timelock;
        uint64 vote;
        uint64 window;
        uint64 claim;
    }

    uint64 public immutable refundPeriod;
    uint64 public immutable timelock;
    uint64 public immutable votePeriod;
    uint64 public immutable window;
    uint64 public immutable claimPeriod;
    /// 시연 전용: 운영 중에도 납부를 받는다 (기획서 규칙은 납부자 명단 고정 = false)
    bool public immutable allowLatePayment;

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

    Proposal[] private _proposals;
    mapping(uint256 => mapping(address => bool)) private _approved;
    mapping(uint256 => mapping(address => bool)) private _challenged;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) private _voted; // id → round → voter

    mapping(address => bool) private _dissolveApproved;
    uint256 public dissolveShare;
    uint64 public claimDeadline;
    mapping(address => bool) public claimed;

    event ExecutiveGranted(address president, address vicePresident, uint64 termEnd);
    event TreasurerAppointed(address treasurer);
    event StaffAdded(address staff);
    event StaffRemoved(address staff);
    event Paid(address payer);
    event Refunded(address payer);
    event Proposed(uint256 id, address proposer, address to, uint256 amount, Tier tier);
    event Approved(uint256 id, address approver);
    event Executed(uint256 id);
    event Cancelled(uint256 id);
    event Challenged(uint256 id, address payer);
    event Voted(uint256 id, address voter, bool support);
    event Resolved(uint256 id, bool passed);
    event Frozen(uint256 id);
    event Unfrozen(uint256 id);
    event ReceiptAttached(uint256 id, bytes32 hash);
    event Dissolved(uint256 snapshot, uint256 share);
    event DissolutionClaimed(address payer, uint256 share);
    event Swept(uint256 amount);

    error WrongPhase();
    error NotAllowed();
    error InvalidInput();
    error InvalidCredential();

    constructor(
        IERC20 token_,
        StudentCertificate cert_,
        address auditor_,
        address residualRecipient_,
        Durations memory d,
        bool allowLatePayment_
    ) Ownable(msg.sender) {
        if (d.refund == 0 || d.timelock == 0 || d.vote == 0 || d.window == 0 || d.claim == 0) revert InvalidInput();
        refundPeriod = d.refund;
        timelock = d.timelock;
        votePeriod = d.vote;
        window = d.window;
        claimPeriod = d.claim;
        allowLatePayment = allowLatePayment_;
        if (
            address(token_) == address(0) || address(cert_) == address(0) || auditor_ == address(0)
                || residualRecipient_ == address(0)
        ) revert InvalidInput();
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

    // 가스: modifier 본문은 쓰는 함수마다 복사되므로 검사는 internal 함수로 빼고 modifier는 호출만 한다 (코드 크기 절감)
    function _checkPhase(Phase p) internal view {
        if (phase() != p) revert WrongPhase();
    }

    modifier inPhase(Phase p) {
        _checkPhase(p);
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
        if (president_ == auditor || vicePresident_ == auditor) revert InvalidInput(); // 감사는 겸직 불가
        if (termEnd_ <= block.timestamp + refundPeriod) revert InvalidInput(); // 운영 기간이 있어야 한다
        president = president_;
        vicePresident = vicePresident_;
        _execRef[president_] = presRef;
        _execRef[vicePresident_] = vpRef;
        termEnd = termEnd_;
        granted = true;
        refundableUntil = uint64(block.timestamp + refundPeriod);
        emit ExecutiveGranted(president_, vicePresident_, termEnd_);
    }

    function appointTreasurer(address t, Credential calldata cred, bytes calldata sig) external {
        if (msg.sender != president || t == president || t == vicePresident || t == auditor) revert NotAllowed();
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

    function pay(Credential calldata cred, bytes calldata sig) external nonReentrant {
        Phase ph = phase();
        bool lateOk = allowLatePayment && ph == Phase.Operating && block.timestamp < termEnd;
        if (ph != Phase.Collecting && !lateOk) revert WrongPhase();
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
        bytes32 key = _payerKey[msg.sender]; // 가스: 스토리지는 한 번만 읽어 지역 변수에 둔다
        _keyUsed[key] = false;
        delete _payerKey[msg.sender];
        payerCount--;
        token.safeTransfer(msg.sender, FEE);
        emit Refunded(msg.sender);
    }

    /// Operating부터는 납부가 없으므로 고정된다. 금액 구간의 기준.
    function totalRaised() public view returns (uint256) {
        return payerCount * FEE;
    }

    // ───────── 지출 ─────────

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 id) external view returns (Proposal memory) {
        return _proposals[id];
    }

    function propose(address to, uint256 amount, string calldata reason)
        external
        inPhase(Phase.Operating)
        returns (uint256 id)
    {
        bool exec = isExecutive(msg.sender);
        if (!exec && !_isActiveStaff(msg.sender)) revert NotAllowed();
        if (to == address(0) || amount == 0 || amount > token.balanceOf(address(this))) revert InvalidInput();
        Tier tier = _classify(amount);
        id = _proposals.length;
        Proposal storage p = _proposals.push();
        p.proposer = msg.sender;
        p.to = to;
        p.amount = amount;
        p.tier = tier;
        p.reason = reason;
        if (exec) _approved[id][msg.sender] = true; // 집행부가 낸 제안은 제안자를 1표로 센다
        emit Proposed(id, msg.sender, to, amount, tier);
    }

    function approveProposal(uint256 id) external inPhase(Phase.Operating) {
        Proposal storage p = _proposals[id];
        Status st = p.status;
        // 가스: 스토리지 조회를 외부 호출(isExecutive)보다 앞에 둔다
        if (_approved[id][msg.sender] || !isExecutive(msg.sender)) revert NotAllowed();
        // 승인 기준을 넘긴 뒤에도 승인을 보탤 수 있다: 승인자가 폐기되면 남은 집행부원이 채운다
        if (st == Status.Frozen || st == Status.Executed || st == Status.Rejected) revert WrongPhase();
        _approved[id][msg.sender] = true;
        emit Approved(id, msg.sender);
        if (st != Status.Proposed) return;
        (uint256 approvals, uint256 required) = _approvals(id);
        if (approvals < required) return;
        if (p.tier == Tier.Small) {
            p.status = Status.Approved;
        } else if (p.tier == Tier.Medium) {
            p.status = Status.Timelock;
            p.timelockEnd = uint64(block.timestamp + timelock);
        } else {
            _openVote(p);
        }
    }

    function execute(uint256 id) external nonReentrant inPhase(Phase.Operating) {
        if (block.timestamp >= termEnd) revert WrongPhase();
        Proposal storage p = _proposals[id];
        if (p.status == Status.Voting && block.timestamp >= p.voteEnd) _resolve(id, p);
        bool ready = p.status == Status.Approved || p.status == Status.Passed
            || (p.status == Status.Timelock && block.timestamp >= p.timelockEnd);
        if (!ready) revert NotAllowed();
        (uint256 approvals, uint256 required) = _approvals(id);
        if (approvals < required) revert NotAllowed();
        p.status = Status.Executed;
        p.executedAt = uint64(block.timestamp);
        token.safeTransfer(p.to, p.amount);
        emit Executed(id);
    }

    /// 제안자 본인이나 집행부가 집행 전 제안을 거둔다. 누적 한도에서도 빠진다.
    function cancel(uint256 id) external {
        Proposal storage p = _proposals[id];
        if (msg.sender != p.proposer && !isExecutive(msg.sender)) revert NotAllowed();
        if (p.status == Status.Executed || p.status == Status.Rejected) revert WrongPhase();
        p.status = Status.Rejected;
        emit Cancelled(id);
    }

    /// 납부자가 대기 중인 중액 제안에 이의를 낸다. 납부자 10%(올림)가 모이면 그 시점부터 3일 투표.
    function challenge(uint256 id) external inPhase(Phase.Operating) {
        Proposal storage p = _proposals[id];
        if (!paid[msg.sender] || _challenged[id][msg.sender]) revert NotAllowed();
        if (p.status != Status.Timelock || block.timestamp >= p.timelockEnd) revert WrongPhase();
        _challenged[id][msg.sender] = true;
        p.challenges++;
        emit Challenged(id, msg.sender);
        if (p.challenges >= _ceilPct(payerCount, 10)) _openVote(p);
    }

    function vote(uint256 id, bool support) external inPhase(Phase.Operating) {
        Proposal storage p = _proposals[id];
        if (!paid[msg.sender] || _voted[id][p.round][msg.sender]) revert NotAllowed();
        if ((p.status != Status.Voting && p.status != Status.Frozen) || block.timestamp >= p.voteEnd) {
            revert WrongPhase();
        }
        _voted[id][p.round][msg.sender] = true;
        if (support) p.votesFor++;
        else p.votesAgainst++;
        emit Voted(id, msg.sender, support);
    }

    /// 투표 기간이 끝난 제안의 결과를 확정한다. 누구나 호출할 수 있다.
    function resolve(uint256 id) external {
        Proposal storage p = _proposals[id];
        if ((p.status != Status.Voting && p.status != Status.Frozen) || block.timestamp < p.voteEnd) {
            revert WrongPhase();
        }
        _resolve(id, p);
    }

    function _resolve(uint256 id, Proposal storage p) internal {
        bool passed = uint256(p.votesFor) + p.votesAgainst >= _ceilPct(payerCount, 20) && p.votesFor > p.votesAgainst;
        emit Resolved(id, passed);
        if (!passed) {
            p.status = Status.Rejected;
        } else if (p.status == Status.Voting) {
            p.status = Status.Passed;
        } else {
            // 동결 해제 가결: 동결 전 상태로 돌아가고 timelock은 남은 시간부터 다시 흐른다
            p.status = p.frozenFrom;
            if (p.status == Status.Timelock) p.timelockEnd = uint64(block.timestamp + p.frozenRemaining);
            emit Unfrozen(id);
        }
    }

    /// 감사가 승인 대기·timelock 중인 제안을 동결한다. 해제는 납부자 투표로만 한다.
    function freeze(uint256 id) external inPhase(Phase.Operating) {
        if (msg.sender != auditor) revert NotAllowed();
        Proposal storage p = _proposals[id];
        if (p.status != Status.Proposed && p.status != Status.Approved && p.status != Status.Timelock) {
            revert WrongPhase();
        }
        p.frozenFrom = p.status;
        p.frozenRemaining = p.status == Status.Timelock && p.timelockEnd > block.timestamp
            ? uint64(p.timelockEnd - block.timestamp)
            : 0;
        p.status = Status.Frozen;
        p.round++;
        p.votesFor = 0;
        p.votesAgainst = 0;
        p.voteEnd = uint64(block.timestamp + votePeriod);
        emit Frozen(id);
    }

    function attachReceipt(uint256 id, bytes32 hash) external {
        Proposal storage p = _proposals[id];
        // 가스: 값 비교 → 스토리지 → 외부 호출 순으로 검사한다
        if (hash == 0 || p.status != Status.Executed || p.receipt != 0 || !isExecutive(msg.sender)) revert NotAllowed();
        p.receipt = hash;
        emit ReceiptAttached(id, hash);
    }

    // ───────── 해산 ─────────

    /// 임기 종료 후엔 누구나 즉시, 그 전엔 Operating에서 집행부가 필요 승인 수만큼 호출해야 해산된다.
    function dissolve() external {
        Phase ph = phase();
        if (block.timestamp < termEnd) {
            if (ph != Phase.Operating) revert WrongPhase();
            if (!isExecutive(msg.sender) || _dissolveApproved[msg.sender]) revert NotAllowed();
            _dissolveApproved[msg.sender] = true;
            (address[3] memory ex, bool[3] memory ok, uint256 required) = _execStatus();
            uint256 n;
            for (uint256 i; i < 3;) {
                if (ok[i] && _dissolveApproved[ex[i]]) n++;
                unchecked { ++i; } // i < 3이라 넘칠 수 없다
            }
            if (n < required) return;
        } else if (ph == Phase.Pending || ph == Phase.Dissolved) {
            revert WrongPhase();
        }
        dissolved = true;
        uint256 snapshot = token.balanceOf(address(this));
        dissolveShare = payerCount == 0 ? 0 : snapshot / payerCount;
        claimDeadline = uint64(block.timestamp + claimPeriod);
        emit Dissolved(snapshot, dissolveShare);
    }

    function claimDissolution() external nonReentrant inPhase(Phase.Dissolved) {
        if (!paid[msg.sender] || claimed[msg.sender] || block.timestamp >= claimDeadline) revert NotAllowed();
        claimed[msg.sender] = true;
        token.safeTransfer(msg.sender, dissolveShare);
        emit DissolutionClaimed(msg.sender, dissolveShare);
    }

    /// 청구 기한 뒤 남은 돈(나머지 포함)을 지정 주소로 보낸다.
    function sweep() external nonReentrant inPhase(Phase.Dissolved) {
        if (block.timestamp < claimDeadline) revert WrongPhase();
        uint256 amount = token.balanceOf(address(this));
        token.safeTransfer(residualRecipient, amount);
        emit Swept(amount);
    }

    function _openVote(Proposal storage p) internal {
        p.status = Status.Voting;
        p.viaVote = true;
        p.round++;
        p.votesFor = 0;
        p.votesAgainst = 0;
        p.voteEnd = uint64(block.timestamp + votePeriod);
    }

    function _ceilPct(uint256 n, uint256 pct) internal pure returns (uint256) {
        return (n * pct + 99) / 100;
    }

    /// 단건 기준으로 구간을 정한 뒤, 7일·임기 누적 한도를 넘으면 상위 절차로 올린다.
    /// shortcut: 부결 안 된 제안을 전부 순회한다(O(n)). 한 임기 제안 수가 수백 건을 넘으면 누적값을 저장하는 방식으로 바꾼다.
    function _classify(uint256 amount) internal view returns (Tier tier) {
        uint256 total = totalRaised();
        if (amount * 100 >= total * 20) return Tier.Large;
        tier = amount <= SMALL_LIMIT && amount * 100 <= total * 5 ? Tier.Small : Tier.Medium;

        uint256 winSmall;
        uint256 winSmallMed;
        uint256 termSmall;
        uint256 termNoVote;
        // 가스: 길이·필드는 스토리지에서 한 번만 읽고, 카운터는 unchecked로 올린다
        uint256 count = _proposals.length;
        for (uint256 i; i < count;) {
            Proposal storage q = _proposals[i];
            Status s = q.status;
            Tier t = q.tier;
            if (s != Status.Rejected && t != Tier.Large) {
                uint256 amt = q.amount;
                bool inWindow = s != Status.Executed || q.executedAt + window > block.timestamp;
                if (t == Tier.Small) {
                    termSmall += amt;
                    if (inWindow) winSmall += amt;
                }
                if (inWindow) winSmallMed += amt;
                if (!q.viaVote) termNoVote += amt;
            }
            unchecked { ++i; } // i < count라 넘칠 수 없다
        }
        if (tier == Tier.Small && (winSmall + amount > WINDOW_SMALL_LIMIT || (termSmall + amount) * 100 > total * 10)) {
            tier = Tier.Medium;
        }
        if ((winSmallMed + amount) * 100 > total * 20 || (termNoVote + amount) * 100 > total * 40) tier = Tier.Large;
    }

    /// 집행부 3명의 유효 여부와 필요 승인 수를 한 번에 구한다.
    /// 가스: isExecutive는 스토리지 읽기와 외부 호출(cert.isValid)이 있어, 승인 수와 기준을 따로 구하면 같은 조회가 두 번 일어난다.
    /// 필요 승인 수 = max(2, 유효 집행부원 과반): 한 명만 남아도 혼자서는 집행할 수 없다.
    function _execStatus() internal view returns (address[3] memory ex, bool[3] memory ok, uint256 required) {
        ex = [president, vicePresident, treasurer];
        uint256 valid;
        for (uint256 i; i < 3;) {
            if (isExecutive(ex[i])) {
                ok[i] = true;
                valid++;
            }
            unchecked { ++i; } // i < 3이라 넘칠 수 없다
        }
        uint256 majority = valid / 2 + 1;
        required = majority > 2 ? majority : 2;
    }

    /// 제안 id에 대해 유효한 집행부원의 승인 수와 필요 승인 수.
    function _approvals(uint256 id) internal view returns (uint256 n, uint256 required) {
        (address[3] memory ex, bool[3] memory ok, uint256 req) = _execStatus();
        for (uint256 i; i < 3;) {
            if (ok[i] && _approved[id][ex[i]]) n++;
            unchecked { ++i; } // i < 3이라 넘칠 수 없다
        }
        required = req;
    }
}
