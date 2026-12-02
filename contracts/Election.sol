// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {StudentCertificate, Credential} from "./StudentCertificate.sol";
import {DuesSafe, CredRef} from "./DuesSafe.sol";

/// 학생회장·부학생회장 러닝메이트 선거. 등록 → commit → reveal → 확정. 재선거는 새로 배포한다.
contract Election {
    struct Team {
        address president;
        address vicePresident;
        address runningMate; // 회장 후보가 지명한 부회장 후보만 합류할 수 있다
        CredRef presRef;
        CredRef vpRef;
    }

    StudentCertificate public immutable cert;
    DuesSafe public immutable safe;
    uint256 public immutable minVotes;
    uint64 public immutable registerEnd;
    uint64 public immutable commitEnd;
    uint64 public immutable revealEnd;
    uint64 public immutable termLength;

    Team[] private _teams; // teamId = 인덱스 + 1, 0번 선택지는 "반대"
    mapping(bytes32 => bool) private _candidateKey;
    mapping(bytes32 => bool) private _voterKey;
    mapping(address => bytes32) private _commitment;
    mapping(address => bool) private _revealed;
    mapping(uint256 => uint256) public tally;
    uint256 public validVotes;
    bool public finalized;
    uint256 public winner;

    event CandidateRegistered(uint256 teamId, address member);
    event VoteCommitted(address voter);
    event VoteRevealed(address voter, uint256 choice);
    event ElectionFinalized(uint256 winner, bool success);

    error WrongPhase();
    error NotAllowed();
    error InvalidCredential();

    constructor(
        StudentCertificate cert_,
        DuesSafe safe_,
        uint256 minVotes_,
        uint64 registerEnd_,
        uint64 commitEnd_,
        uint64 revealEnd_,
        uint64 termLength_
    ) {
        if (!(block.timestamp < registerEnd_ && registerEnd_ < commitEnd_ && commitEnd_ < revealEnd_)) revert WrongPhase();
        if (termLength_ <= safe_.refundPeriod()) revert WrongPhase(); // 임기가 환불 기간보다 길어야 운영 기간이 생긴다
        cert = cert_;
        safe = safe_;
        minVotes = minVotes_;
        registerEnd = registerEnd_;
        commitEnd = commitEnd_;
        revealEnd = revealEnd_;
        termLength = termLength_;
    }

    function teamCount() external view returns (uint256) {
        return _teams.length;
    }

    /// 기획서 표의 조회 함수 이름(candidates)을 따른다.
    function candidates(uint256 teamId) external view returns (Team memory) {
        return _teams[teamId - 1];
    }

    function hasCommitted(address voter) external view returns (bool) {
        return _commitment[voter] != 0;
    }

    // ───────── 후보 등록 ─────────

    function registerCandidate(Credential calldata cred, bytes calldata sig, address runningMate)
        external
        returns (uint256 teamId)
    {
        if (block.timestamp >= registerEnd) revert WrongPhase();
        if (runningMate == address(0) || runningMate == msg.sender) revert NotAllowed();
        Team storage t = _teams.push();
        t.runningMate = runningMate;
        t.president = msg.sender;
        t.presRef = _candidate(cred, sig);
        teamId = _teams.length;
        emit CandidateRegistered(teamId, msg.sender);
    }

    function joinTeam(uint256 teamId, Credential calldata cred, bytes calldata sig) external {
        if (block.timestamp >= registerEnd) revert WrongPhase();
        Team storage t = _teams[teamId - 1];
        if (t.vicePresident != address(0) || msg.sender != t.runningMate) revert NotAllowed();
        t.vicePresident = msg.sender;
        t.vpRef = _candidate(cred, sig);
        emit CandidateRegistered(teamId, msg.sender);
    }

    /// 본인 증명서만 받고, 같은 학생(studentKey)은 한 팀에만 들어갈 수 있다.
    function _candidate(Credential calldata cred, bytes calldata sig) internal returns (CredRef memory) {
        // 감사는 겸직 불가: 감사가 당선되면 grantExecutive가 revert해 finalize가 영원히 막힌다
        if (msg.sender == safe.auditor()) revert NotAllowed();
        (bool ok, bytes32 key) = cert.verify(cred, sig, msg.sender);
        if (!ok) revert InvalidCredential();
        if (_candidateKey[key]) revert NotAllowed();
        _candidateKey[key] = true;
        return CredRef(cred.issuer, cred.id, cred.expiresAt);
    }

    // ───────── 투표 ─────────

    /// commitment = keccak256(abi.encodePacked(choice, salt, voter)). 주소가 들어가 남의 해시를 복사해 쓸 수 없다.
    function commitVote(bytes32 commitment, Credential calldata cred, bytes calldata sig) external {
        if (block.timestamp < registerEnd || block.timestamp >= commitEnd) revert WrongPhase();
        (bool ok, bytes32 key) = cert.verify(cred, sig, msg.sender);
        if (!ok) revert InvalidCredential();
        if (_voterKey[key] || _commitment[msg.sender] != 0 || commitment == 0) revert NotAllowed();
        _voterKey[key] = true;
        _commitment[msg.sender] = commitment;
        emit VoteCommitted(msg.sender);
    }

    function revealVote(uint256 choice, bytes32 salt) external {
        if (block.timestamp < commitEnd || block.timestamp >= revealEnd) revert WrongPhase();
        bytes32 c = _commitment[msg.sender];
        if (c == 0 || _revealed[msg.sender] || choice > _teams.length) revert NotAllowed();
        if (keccak256(abi.encodePacked(choice, salt, msg.sender)) != c) revert NotAllowed();
        _revealed[msg.sender] = true;
        tally[choice]++;
        validVotes++;
        emit VoteRevealed(msg.sender, choice);
    }

    // ───────── 확정 ─────────

    /// 무효(동점, 최소 투표 미달, 완성 팀 없음, 단독 후보 찬성 ≤ 반대)면 success=false로 끝나고 재선거한다.
    function finalize() external {
        if (block.timestamp < revealEnd) revert WrongPhase();
        if (finalized) revert NotAllowed();
        finalized = true;

        uint256 best;
        uint256 bestVotes;
        uint256 complete;
        bool tie;
        // 가스: 팀 수와 득표수는 스토리지에서 한 번만 읽고, 카운터는 unchecked로 올린다
        uint256 count = _teams.length;
        for (uint256 id = 1; id <= count;) {
            if (_teams[id - 1].vicePresident != address(0)) {
                complete++;
                uint256 votes = tally[id];
                if (best == 0 || votes > bestVotes) {
                    best = id;
                    bestVotes = votes;
                    tie = false;
                } else if (votes == bestVotes) {
                    tie = true;
                }
            }
            unchecked { ++id; } // id <= count라 넘칠 수 없다
        }

        bool success = complete > 0 && validVotes >= minVotes && !tie;
        if (success && complete == 1) success = bestVotes > tally[0];
        if (!success) {
            emit ElectionFinalized(0, false);
            return;
        }
        winner = best;
        Team storage t = _teams[best - 1];
        safe.grantExecutive(t.president, t.vicePresident, t.presRef, t.vpRef, uint64(block.timestamp + termLength));
        emit ElectionFinalized(best, true);
    }
}
