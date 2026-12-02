// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// 학교가 오프체인에서 서명해 학생에게 준 증명서. 체인에는 제출될 때만 올라온다.
struct Credential {
    uint256 id;
    address issuer;
    address holder;
    bytes32 studentKey; // keccak256(학교 비밀값, 학번): 재발급해도 같다
    bool isStudent;
    uint64 expiresAt;
}

/// 학생 증명서(VC) 발급자 관리, 서명 검증, 폐기.
contract StudentCertificate is Ownable, EIP712 {
    bytes32 private constant CREDENTIAL_TYPEHASH = keccak256(
        "Credential(uint256 id,address issuer,address holder,bytes32 studentKey,bool isStudent,uint64 expiresAt)"
    );

    address public issuer; // 발급자는 학교 1곳: 여러 곳이면 같은 학생의 studentKey가 둘이 된다
    mapping(address => mapping(uint256 => bool)) private _revoked;

    event IssuerRegistered(address issuer, string name);
    event IssuerRemoved(address issuer);
    event CredentialRevoked(address issuer, uint256 id);

    error InvalidIssuer();
    error AlreadyRevoked();

    constructor() Ownable(msg.sender) EIP712("StudentCertificate", "1") {}

    function registerIssuer(address issuer_, string calldata name) external onlyOwner {
        if (issuer_ == address(0) || issuer != address(0)) revert InvalidIssuer();
        issuer = issuer_;
        emit IssuerRegistered(issuer_, name);
    }

    function removeIssuer(address issuer_) external onlyOwner {
        if (issuer_ != issuer || issuer_ == address(0)) revert InvalidIssuer();
        issuer = address(0);
        emit IssuerRemoved(issuer_);
    }

    function isIssuer(address a) public view returns (bool) {
        return a != address(0) && a == issuer;
    }

    /// 폐기 키에 msg.sender를 넣어 다른 발급자의 증명서는 폐기할 수 없다.
    function revoke(uint256 id) external {
        if (_revoked[msg.sender][id]) revert AlreadyRevoked();
        _revoked[msg.sender][id] = true;
        emit CredentialRevoked(msg.sender, id);
    }

    function isRevoked(address issuer_, uint256 id) public view returns (bool) {
        return _revoked[issuer_][id];
    }

    /// 등록된 발급자, 미폐기, 미만료. 집행부원처럼 증명서 원본 없이 권한을 다시 확인할 때 쓴다.
    function isValid(address issuer_, uint256 id, uint64 expiresAt) public view returns (bool) {
        return isIssuer(issuer_) && !_revoked[issuer_][id] && block.timestamp < expiresAt;
    }

    /// 무효여도 revert하지 않고 (false, 0)을 돌려준다. submitter는 증명서를 낸 사람(호출 컨트랙트가 넘김).
    function verify(Credential calldata cred, bytes calldata sig, address submitter)
        external
        view
        returns (bool valid, bytes32 studentKey)
    {
        // 가스: 값 비교와 스토리지 조회를 먼저 하고, 비싼 서명 복구(ecrecover)는 마지막에 한다
        if (!cred.isStudent || submitter != cred.holder || !isValid(cred.issuer, cred.id, cred.expiresAt)) {
            return (false, bytes32(0));
        }
        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    CREDENTIAL_TYPEHASH, cred.id, cred.issuer, cred.holder, cred.studentKey, cred.isStudent, cred.expiresAt
                )
            )
        );
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, sig);
        if (err != ECDSA.RecoverError.NoError || signer != cred.issuer) return (false, bytes32(0));
        return (true, cred.studentKey);
    }
}
