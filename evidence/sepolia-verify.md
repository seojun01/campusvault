| 시나리오 | 함수 | 호출자 | 입력 | 실행 조건 | 예상 결과 | 결과 | tx |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ① 선거(commit-reveal) | registerCandidate | 회장 | 증명서, 러닝메이트=부회장 | 등록 기간, 유효한 증명서 | 1번 팀 등록 | 성공 | 0x4ea502a03784fdc705c88a404dcd36c4a8c14b11062c17a790f6b73aa7e606d5 |
| ① 선거(commit-reveal) | joinTeam | 부회장 | teamId=1, 증명서 | 지명된 러닝메이트 | 부회장 후보 합류 | 성공 | 0xc3402a43992cb837b74f65c8cdd0760b219d411481024c66a4c60fec3949a4dd |
| ① 선거(commit-reveal) | registerCandidate | 감사 | 감사의 증명서 | 감사는 집행부 겸직 불가 | 거부 | 실패(예상대로) NotAllowed | 0xc062098a355c2b79e9a95fd3f8e8fbad12957d1577c16dfbd6dc679bbf391afa |
| ① 선거(commit-reveal) | commitVote | 투표자1 | keccak(선택=1, salt, 내 주소) | 투표 기간, 유효한 증명서 | commit 기록 | 성공 | 0xb30bce19d896af7bfdb64bd8804186e58af86669dae46003574dfcbb2b963ed7 |
| ① 선거(commit-reveal) | commitVote | 투표자2 | keccak(선택=1, salt, 내 주소) | 투표 기간, 유효한 증명서 | commit 기록 | 성공 | 0x116f7ec87f26cecd743549407aec1fb84b664e012ed28dc65ad39639241b37b7 |
| ① 선거(commit-reveal) | commitVote | 투표자3 | 투표자1의 commit 값 복사 | 투표 기간, 유효한 증명서 | commit 기록 | 성공 | 0x3f88b0c053a22aa44407f0f1247345e6357dda6bffc5f586a936768b4d41f20a |
| ① 선거(commit-reveal) | revealVote | 투표자1 | 선택=1, salt | 공개 기간, 해시 일치 | 1번 팀 득표 | 성공 | 0x3cdc3ebe45d2e7a26be01d34db888748d1c33b9f90f15ec404ac6407b9119dca |
| ① 선거(commit-reveal) | revealVote | 투표자2 | 선택=1, salt | 공개 기간, 해시 일치 | 1번 팀 득표 | 성공 | 0xab1149271eb3640cc8bd9e1047ad63d8802dc11109a735cad6632cb401549897 |
| ① 선거(commit-reveal) | revealVote | 투표자3 | 투표자1의 선택·salt | 해시에 투표자 주소 포함 | 복사한 commit은 공개 불가 | 실패(예상대로) NotAllowed | 0xfa60527253a4a777b12f38645c211173ab20865f83f10824bc714563f3427f42 |
| ① 선거(commit-reveal) | finalize | 투표자1 | - | 공개 기간 종료, 최소 2표 | 1번 팀 당선 → 금고에 회장·부회장 권한 | 성공 | 0x3f8520890cddc0f1cebf546e8cc633c6fd94798eecbf4fd97d041e0ea1d289eb |
| ② 집행부 구성·회비 납부 | appointTreasurer | 회장 | 재정국장 주소, 증명서 | 회장만 | 재정국장 대기 | 성공 | 0x4d88bc40623f654afbc10441c79ac37a2aa95cfc67fe65436a80127df10d27e0 |
| ② 집행부 구성·회비 납부 | confirmTreasurer | 부회장 | - | 부회장만 | 재정국장 확정 | 성공 | 0xbe4bbaa92215c9d927628d515cbb81c18a60a5bcdf006c74f4d9f4495526b2ac |
| ② 집행부 구성·회비 납부 | pay | 학생2 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x0d7f3577bfc5a640774780292f4fd28aae0cb46476225704feffa48b151e4a39 |
| ② 집행부 구성·회비 납부 | pay | 학생3 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0xcf1908a6632d4284a12be84c2c3be672e44a480e88a1cb350b2a834ee52bc0a3 |
| ② 집행부 구성·회비 납부 | pay | 학생6 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x9256b065d12ddf4167f4ea74d99cf4a520e8815b56e1a5cb94b8791f1aa6fe12 |
| ② 집행부 구성·회비 납부 | pay | 학생11 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x05070f191168ffab584d9317c395a5ff655fa9de4baf5e4ccec4def99c767d82 |
| ② 집행부 구성·회비 납부 | pay | 학생10 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x4c758aa08f152ca8b63046a6cef4dbeb9563b8fdecf7a65f6bc776737340a96f |
| ② 집행부 구성·회비 납부 | pay | 학생8 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0xa6e65631fad474c585edd93f9c07637e01e2cb18709d5c16ceab0bff810efab6 |
| ② 집행부 구성·회비 납부 | pay | 학생12 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x438a4cc22cd97410d58dfd3acf00893b8a6e4a2c98b739cc372bc3cbad11a29e |
| ② 집행부 구성·회비 납부 | pay | 학생1 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x11b0b0a435ab3e98a225345aafa25ad8bb5bac615df813557b30e5af1a793fd4 |
| ② 집행부 구성·회비 납부 | pay | 학생4 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0xad5f7532eff1a59632c48b3756e298872a74027bae88123315ca391e20a5ef99 |
| ② 집행부 구성·회비 납부 | pay | 학생0 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0xfc7e276dce3dbe35a7a1bd7f0e3b3604243f3ea170bbe2da4c7c257b29153868 |
| ② 집행부 구성·회비 납부 | pay | 학생7 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0xc8bc936f700eb66fe27ef27ab295605368e234a6576e712fea44b531e5c20f60 |
| ② 집행부 구성·회비 납부 | pay | 학생5 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x0196cfbf037991550c20bb572241adef779e0700500548448a0dfe8694f40b8b |
| ② 집행부 구성·회비 납부 | pay | 학생9 | 증명서 (회비 12,000원 승인 후) | 모금 기간, 유효한 증명서, 처음 납부 | 납부자 등록 | 성공 | 0x5691e9237ea29e0f54b7eb97c2eb6fbbf1e83355ee1adb8b3e207735a70cc573 |
| ② 집행부 구성·회비 납부 | claimRefund | 학생12 | - | 환불 기간 안, 납부자 | 12,000원 환불, 납부자 13→12명 | 성공 | 0x391874e27f56f4ca524ec26ea2fcc95783a9113f41c9813af5176fd336824ffe |
| ② 집행부 구성·회비 납부 | pay | 학생0의 두 번째 지갑 | 학생0과 같은 studentKey로 재발급된 증명서 | studentKey당 1회 | 거부 (1인 1표) | 실패(예상대로) NotAllowed | 0x8ff58e5f1db28cb82cb4701dac62221f323d4780c3247c93451af0ef0c7c406e |
| ② 집행부 구성·회비 납부 | addStaff | 회장 | 외부인 주소 + 학생1의 증명서 | 증명서 holder = 등록 대상 | 거부 | 실패(예상대로) InvalidCredential | 0xa02b12081d2d807a3315118dbc888bf96376ba2a04e29ffae9ff2668e0ab0b5f |
| ② 집행부 구성·회비 납부 | claimRefund | 학생0 | - | 환불 기간 종료 후 | 거부 | 실패(예상대로) WrongPhase | 0x42d84c0d60a9f09430d5e7aaf51d4da3779a66a67a16b404415f4f61444e525b |
| ③ 지출 규칙 | propose | 학생0 | 5,000원 | 집행부·실무진만 제안 | 거부 | 실패(예상대로) NotAllowed | 0x02f37d6c9b2c41b3b9eea3c67261e7ebdde3aa630a84fdcbc3245f2976d0b6bc |
| ③ 지출 규칙 | propose | 회장 | 5,000원, "MT 간식" | 집행부, 운영 단계 | 소액으로 분류 | 성공 | 0xe609a89ef9587631072a2e1e298792ec8877800ccc218efb994eddb578a4c83d |
| ③ 지출 규칙 | execute | 회장 | id=0 | 승인 2명 필요 (제안자 1명뿐) | 거부 | 실패(예상대로) NotAllowed | 0x2dac60d1c54a8ea50ab3f934322d8d527a6c88ce0dc3be992fe7526c24679f5a |
| ③ 지출 규칙 | approveProposal | 부회장 | id=0 | 집행부 | 승인 2명 → 집행 가능 | 성공 | 0xd2d7e9ecc993acf2efef5681423fe0ca425caddbeaec2b5644538d518c738582 |
| ③ 지출 규칙 | execute | 재정국장 | id=0 | 승인 완료 | 5,000원 송금 | 성공 | 0x9de4abb72f465f1ef495d6268b8ba787a7dd795128536cde8bc9b357f4112efc |
| ③ 지출 규칙 | attachReceipt | 재정국장 | id=0, keccak(영수증) | 집행 완료, 집행부 | 영수증 해시 기록 | 성공 | 0x1e979083d882e26889a9ef09d24593004b4f22eb86629e36e0e9312c51aa55d5 |
| ③ 지출 규칙 | propose | 회장 | 20,000원, "축제 현수막" | 집행부, 운영 단계 | 중액으로 분류 | 성공 | 0xf916dd76c1b710b4d238e37c5c32e36aa4da7e4511313dde550dbd46305934f9 |
| ③ 지출 규칙 | approveProposal | 부회장 | id=1 | 집행부 | 공개 대기(이의 기간) 시작 | 성공 | 0xebf6941c3dfa5716034047b90385082feb1b866275c01e9b389e4cecf2319073 |
| ③ 지출 규칙 | challenge | 학생0 | id=1 | 납부자, 공개 대기 중 | 이의 1명 | 성공 | 0xaff982ce652313dd44aac6c7b5833b453234ebf756c30ffe864165fe13a29b89 |
| ③ 지출 규칙 | challenge | 학생1 | id=1 | 납부자, 공개 대기 중 | 이의 2명(10%) → 납부자 투표 시작 | 성공 | 0x7b30d655b507ec341a3b9fac68662c9f6a91199da4974b47ee39d710162c19a5 |
| ③ 지출 규칙 | propose | 회장 | 40,000원, "축제 무대 대여" | 집행부, 운영 단계 | 고액으로 분류 | 성공 | 0x960f2a02dd389123dc40627f38be6e65f7dc66fc3e79fa814fb2a9a30a2ebdc3 |
| ③ 지출 규칙 | approveProposal | 재정국장 | id=2 | 집행부 | 납부자 투표 시작 | 성공 | 0xdd19af2066c0d419fad1725c95ea8324bb32c3e66b30be05cdee4d9f1a7a7c29 |
| ③ 지출 규칙 | propose | 회장 | 4,000원, "간식 추가 구매" | 집행부, 운영 단계 | 고액(누적 한도로 승격)으로 분류 | 성공 | 0x56068a85da9eba01d505b72d894fa61cf5fa8bc9a086b935df6c326ad2f0fc25 |
| ③ 지출 규칙 | cancel | 회장 | id=3 | 제안자 또는 집행부 | 취소 (누적에서 빠짐) | 성공 | 0x18f1b5cbc72eb08a6fff4bb2b9df410ab6eec94c38256c22577e629534a62c0c |
| ③ 지출 규칙 | propose | 회장 | 2,000원, "사무용품" | 집행부, 운영 단계 | 소액으로 분류 | 성공 | 0x9135dfb5d081cea4dbff88ad1e2a560e1d25bc935141f10c19b17c1b1a11fdf3 |
| ③ 지출 규칙 | freeze | 학생0 | id=4 | 감사만 동결 | 거부 | 실패(예상대로) NotAllowed | 0x57091ff97d55d9ebf42b76e65526d96033adb6a220a24dbf5bb88b508a354ebe |
| ③ 지출 규칙 | freeze | 감사 | id=4 | 감사, 집행 전 제안 | 동결 + 해제 투표 시작 | 성공 | 0x0ef33d053df9ca573e5ed6bdc15b324d040cb6a45c2e6ecc5978394f3b46e615 |
| ④ 납부자 투표 | vote | 학생0 | id=1, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0xf21a9982292701cfec832600d05fee3d275c94febc5904bb9dd21bb30eab82a8 |
| ④ 납부자 투표 | vote | 학생1 | id=1, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x5e8387201456eca35eff9b3c1690bf2423a460ad675f28d778350c630067b6cb |
| ④ 납부자 투표 | vote | 학생2 | id=1, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x0ac632d52147c7a88c5565e40ee531d7d60574dfadcab17aa89bec52c8dff55d |
| ④ 납부자 투표 | vote | 학생3 | id=1, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0xcfc1bb6a86c9ca3cf5045fca9fb548d6198522e5257d2e4a8d863deb857f9d67 |
| ④ 납부자 투표 | vote | 학생0 | id=2, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x5589825fd5149d6e8ed5d44a7d244b4693748b97245e5f2cf5d87b5fb58ddb94 |
| ④ 납부자 투표 | vote | 학생1 | id=2, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0xffd1cba8b23c6fcc0670dd8ffe6ed652547a0281bb7e35afd0f1114e03ab8df0 |
| ④ 납부자 투표 | vote | 학생2 | id=2, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x1025b2ed03031f72b962c4dc0d4be209ee057f444959c046b4d21763ec4a430d |
| ④ 납부자 투표 | vote | 학생3 | id=2, 반대 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x8fd8bcf5b1bfa36bbe9a596e8317369423b127dd21f3a728134e0df2398263f6 |
| ④ 납부자 투표 | vote | 학생0 | id=4, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x606565fb0f0563e6267c86d1562ebd0a7822689365077c14c703bce007dc7264 |
| ④ 납부자 투표 | vote | 학생1 | id=4, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x2b384c326f9ab38dbaf0c7ef990a2502c9f89901121ba2357c554e693d1615ec |
| ④ 납부자 투표 | vote | 학생2 | id=4, 찬성 | 납부자, 투표 기간, 처음 투표 | 표 집계 | 성공 | 0x730771c0594c8c325803fc336bd353dd6e7684ebb95022376359971a77bda7c4 |
| ④ 납부자 투표 | vote | 미납 외부인 | id=2, 찬성 | 납부자만 | 거부 | 실패(예상대로) NotAllowed | 0xe9f321ff32155b43b77e6adb8122b808b266b9998256965950b33e0b5134dfa0 |
| ④ 납부자 투표 | vote | 학생0 | id=2, 찬성 | 제안당 1표 | 거부 | 실패(예상대로) NotAllowed | 0x5f4733bcd651bdf34ed389ee1ca5ff57e0e6df010ba84e2d4dfac1c923bfcde7 |
| ④ 납부자 투표 | execute | 재정국장 | id=2 | 투표 기간 종료 전 | 거부 | 실패(예상대로) NotAllowed | 0x63cc36c216d8c45bedf555ac4c2b6df32f57b03987df42f880bed7ad589a07d4 |
| ④ 납부자 투표 | execute | 재정국장 | id=1 | 투표 종료, 정족수·과반 충족 | 가결 확정 후 20,000원 송금 | 성공 | 0x12610f78cabd914dc005feac85cc4613986c6ec6482f221deda4fc283d75b296 |
| ④ 납부자 투표 | execute | 재정국장 | id=2 | 투표 종료, 찬성 3 > 반대 1 | 가결 확정 후 40,000원 송금 | 성공 | 0xe5b9e6d3639483826e0e937e5eda17f935fbdbd139849767bec198860b5c50fd |
| ④ 납부자 투표 | resolve | 학생5 | id=4 | 해제 투표 종료, 가결 | 동결 해제 → 승인 대기로 복귀 | 성공 | 0x4f139aff5555ad96b8ab17c444409d5e4af73c192292c2b67b22a37c435fffac |
| ⑤ 해산·정산 | dissolve | 회장 | - | 임기 중엔 집행부 2명 | 해산 승인 1명 | 성공 | 0xbf937053d1cc069baf3a2705796cae4a5841edac577a947505b1f5ae9c924839 |
| ⑤ 해산·정산 | dissolve | 부회장 | - | 임기 중엔 집행부 2명 | 해산, 1인 환급액 확정 | 성공 | 0xb4f3c7c230204d075a84867d862a6ecd9be3d5897557830e6631ecb594f5aa2b |
| ⑤ 해산·정산 | claimDissolution | 학생0 | - | 납부자, 청구 기한 안 | 1인 몫 환급 | 성공 | 0xf879a2db9e31966c9e272648102683a9ea03948985b6659e9ea07e2bdc750d88 |
| ⑤ 해산·정산 | claimDissolution | 학생1 | - | 납부자, 청구 기한 안 | 1인 몫 환급 | 성공 | 0xec3a61b36f8f99d1f3ba678275f2500444bb780b41225762c68739da5798c822 |
| ⑤ 해산·정산 | claimDissolution | 학생2 | - | 납부자, 청구 기한 안 | 1인 몫 환급 | 성공 | 0xafe23e1883801e5bd1e2656b16b8e586a77b4cfd58074fe87d0982696dd04bfe |
| ⑤ 해산·정산 | claimDissolution | 학생3 | - | 납부자, 청구 기한 안 | 1인 몫 환급 | 성공 | 0x11de5fa56e290ec757b65607cc1acdab30c903a6f5ffa8f6783a0f8b6207c69c |
| ⑤ 해산·정산 | claimDissolution | 학생0 | - | 1회만 | 거부 | 실패(예상대로) NotAllowed | 0x14d62430769e42a0201a924b533339276c6f7833788411f9ccb180c8724f2cfd |
| ⑤ 해산·정산 | claimDissolution | 미납 외부인 | - | 납부자만 | 거부 | 실패(예상대로) NotAllowed | 0x8a7431751888e12fdc9024b481d98972198bba02cdff965ac8faf0b05c7a9415 |
| ⑤ 해산·정산 | sweep | 학생5 | - | 청구 기한 이후 | 거부 | 실패(예상대로) WrongPhase | 0x2aa544e5ab0f00671e5e77d288de2d535c476e1951ff531d17b09d56faabedc8 |
| ⑤ 해산·정산 | sweep | 학생5 | - | 청구 기한 지남 | 남은 돈을 지정 주소로 | 성공 | 0x810a43c83f333c5db10730685615d781c3b736d5cc42d5a0c95a99762c69354d |
