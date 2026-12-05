# CampusVault

학생회비를 컨트랙트에 넣고, 선거로 뽑힌 집행부가 정해진 규칙 안에서만 쓰게 하는 학생회 거버넌스 dApp입니다.

> 블록체인 강의 개인 프로젝트입니다. 로컬 체인과 Sepolia 테스트넷, 모의 원화 토큰만 쓰며 실제 돈과 무관합니다.

## 구조

학교가 학생을 증명하고 → 학생이 집행부를 뽑고 → 집행부가 회비를 관리하고 → 납부자가 집행부를 감시합니다.

```mermaid
flowchart LR
    School["학교 (발급자)"] -->|발급자 등록·폐기| Cert["StudentCertificate"]
    Cert -->|증명서 검증| Election["Election"]
    Cert -->|증명서 검증| Safe["DuesSafe"]
    Election -->|집행부 권한 부여| Safe
    Student["학생"] -->|후보 등록·투표| Election
    Student -->|납부·환불·이의·투표| Safe
```

| 컨트랙트 | 역할 |
| --- | --- |
| `StudentCertificate` | 학교가 EIP-712로 서명한 학생 증명서의 검증과 폐기 |
| `Election` | 회장·부회장 러닝메이트 선거 (등록 → commit → reveal → 확정) |
| `DuesSafe` | 회비 금고: 납부·환불, 지출 승인, 대기·이의·투표, 동결, 해산 정산 |
| `MockKRW` | 모의 원화 ERC-20 (1 토큰 = 1원, 누구나 발행 가능) |

증명서 본체는 학생이 보관하며, 이름·학번은 체인에 올라가지 않습니다. 학생 식별에는 학교 비밀값으로 해시한 `studentKey`를 써서, 지갑을 바꾸거나 재발급해도 1인 1표가 유지됩니다.

## 금고 규칙

단계: `Pending` → `Collecting`(14일, 납부·환불) → `Operating`(지출) → `Dissolved`(균등 환급)

회비는 12,000원이고, 지출 구간은 모금 총액을 기준으로 나눕니다.

| 구간 | 기준 | 집행 조건 |
| --- | --- | --- |
| 소액 | 3만 원 이하이면서 모금 총액의 5% 이하 | 집행부 2인 승인 |
| 중액 | 소액도 고액도 아닌 지출 | 승인 후 3일 대기. 납부자 10%가 이의를 내면 투표로 승격 |
| 고액 | 모금 총액의 20% 이상 | 승인 + 납부자 투표 (참여 20% 이상, 찬성 > 반대) |

- 집행부는 회장·부회장(선출)과 재정국장(회장 지명, 부회장 확인)입니다. 실무진은 제안만 할 수 있습니다.
- 필요 승인 수는 `max(2, 유효 집행부원 과반)`입니다.
- 쪼개기 방지: 7일 소액 누적 6만 원, 임기 소액 누적 10%를 넘으면 중액이 됩니다. 7일 소액+중액 누적 20%, 임기 투표 없는 지출 누적 40%를 넘으면 고액이 됩니다.
- 감사는 집행 전 제안을 동결할 수 있고, 해제는 납부자 투표로만 합니다.
- 해산은 임기 중에는 집행부 승인으로, 임기 종료 후에는 누구나 할 수 있습니다. 청구 기한(90일) 뒤 남은 돈은 지정 주소로 보냅니다.

위 기간은 기획값이며 배포할 때 정합니다. 공개 시연 배포는 환불 1시간, 대기 6시간, 투표 8시간, 청구 3일을 쓰고, 운영 단계의 늦은 납부를 허용합니다.

## 보안 대응

| 위협 | 대응 |
| --- | --- |
| 재진입 | CEI 패턴 + `ReentrancyGuard` |
| 중복 투표·납부 (시빌) | 학생 증명서 검증 + `studentKey` 기록 |
| 남의 증명서 사용 | 제출자와 `holder` 일치 검사 |
| commit 복사 | 해시에 투표자 주소 포함 |
| 지출 쪼개기 | 7일·임기 누적 한도 |
| 집행부 1인 독단 | 필요 승인 수 최소 2, 집행 시점에 다시 계산 |

## 시작하기

Node.js 22 기준입니다.

```bash
npm install
npm --prefix frontend install
npm test                        # 컨트랙트·발급 API 테스트
npm --prefix frontend test      # 프론트엔드 테스트
```

### 로컬 시연

```bash
npm run demo:node   # 터미널 1: 로컬 체인
npm run demo:seed   # 터미널 2: 배포, 선거, 학생 12명 납부, 14일 경과
npm run demo:ui     # 터미널 2: http://localhost:5173
```

MetaMask에 Hardhat 기본 계정(`demo:node`가 출력하는 공개 테스트 키)을 가져와 씁니다. 실제 자금이 있는 네트워크에서는 절대 쓰지 마세요.

| 계정 번호 | 역할 |
| --- | --- |
| 0 / 1 / 2 / 3 | 배포자 / 학교 / 감사 / 잔여금 수령 |
| 4 / 5 / 6 / 7 | 회장 / 부회장 / 재정국장 / 실무진 |
| 8–19 | 학생 (납부자) |

노드를 다시 켜면 체인이 초기화되므로 `demo:seed`부터 다시 실행합니다. MetaMask의 활동 기록 초기화가 필요할 수 있습니다.

## Sepolia 배포

1. `.env.example`을 `.env`로 복사해 채웁니다. `.env`는 커밋하지 않습니다.
2. 학생회를 구성합니다. 스크립트가 중간에 멈추면 안내에 따라 사이트에서 회장 후보 등록과 재정국장 지명을 합니다.
   ```bash
   npx hardhat run scripts/setup-council.js --network sepolia
   ```
3. `frontend/`를 Vercel에 배포합니다. 환경변수:

   | 이름 | 값 |
   | --- | --- |
   | `VITE_CHAIN_ID`, `CHAIN_ID` | `11155111` |
   | `CERT_ADDRESS` | 배포된 `StudentCertificate` 주소 |
   | `SCHOOL_KEY` | `.env`와 같은 학교 서명 키 |
   | `STUDENT_SECRET`, `CODE_SECRET` | 긴 무작위 문자열 |
   | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | 인증 코드를 보낼 Gmail 계정 |
   | `ALLOWED_DOMAIN` | 발급을 허용할 메일 도메인 (기본 `hallym.ac.kr`) |

4. 운영 명령 (`OP` = `status`, `approve`, `resolve`, `execute`, `dissolve`):
   ```bash
   OP=approve ID=0 npx hardhat run scripts/ops.js --network sepolia
   ```

## 폴더

```
contracts/        컨트랙트 (test/ 는 재진입 공격용 토큰)
test/             Hardhat 테스트
scripts/          배포, 학생회 구성, 증명서 발급, 운영 명령
frontend/src/     React + ethers.js 웹 UI
frontend/api/     학교 메일 인증 증명서 발급 (Vercel 함수)
```

## 기술 스택

Solidity 0.8.24 · OpenZeppelin 5 · Hardhat 2 · React 18 · ethers 6 · Vite

## 한계

- reveal 이후에는 누가 어디에 투표했는지 공개됩니다.
- 1인 1표는 학교의 정직함과 비밀값 관리에 의존합니다.
- 제출한 증명서 내용은 트랜잭션 calldata로 영구 공개되며, 같은 `studentKey`로 참여 이력이 연결됩니다.
- 영수증의 실제성, 투표 매수, 집행부 담합은 코드만으로 막을 수 없습니다.
- 지출 구간 판정은 제안 목록을 순회하므로, 한 임기 제안이 수백 건을 넘으면 누적값 저장 방식으로 바꿔야 합니다.
