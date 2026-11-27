// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MockKRW} from "../MockKRW.sol";

interface ITokenReceiver {
    function onTokenReceived() external;
}

/// 재진입 테스트용: transfer 받는 쪽이 컨트랙트면 콜백한다 (ERC-777식 hook).
contract ReentrantToken is MockKRW {
    constructor() MockKRW("Reentrant KRW", "rKRW") {}

    function transfer(address to, uint256 amount) public override returns (bool) {
        bool ok = super.transfer(to, amount);
        if (to.code.length > 0) ITokenReceiver(to).onTokenReceived();
        return ok;
    }
}

/// 콜백 안에서 미리 정해 둔 호출(target, data)을 한 번 다시 시도하는 공격 컨트랙트.
contract Attacker is ITokenReceiver {
    address public target;
    bytes public data;

    function exec(address t, bytes calldata d) external {
        (bool ok, bytes memory r) = t.call(d);
        if (!ok) assembly { revert(add(r, 32), mload(r)) }
    }

    function arm(address t, bytes calldata d) external {
        target = t;
        data = d;
    }

    function onTokenReceived() external override {
        if (target == address(0)) return;
        address t = target;
        target = address(0);
        (bool ok, bytes memory r) = t.call(data);
        if (!ok) assembly { revert(add(r, 32), mload(r)) }
    }
}
