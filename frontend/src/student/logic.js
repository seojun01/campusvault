// 학생 화면이 "지금 몇 단계인지", "무엇을 해야 하는지"를 정하는 순수 함수들 (React와 무관, logic.test.js로 검증)

export const STEPS = ["지갑 연결", "학생 증명서", "회비 내기"];
const S = { Proposed: 0, Approved: 1, Timelock: 2, Voting: 3, Frozen: 4, Passed: 5, Executed: 6, Rejected: 7 };

/// 단계 완료 여부와 지금 단계(모두 끝나면 3)
export function stepState({ account, eth, cred, isPayer }) {
  const done = [!!account && eth > 0n, !!cred, !!isPayer];
  const current = done.indexOf(false);
  return { done, current: current === -1 ? 3 : current };
}

/// 정족수 = 납부자의 20% 올림 (컨트랙트 _ceilPct와 같은 계산)
export const quorum = (payers) => Number((BigInt(payers) * 20n + 99n) / 100n);

export function remaining(sec) {
  if (sec < 0) return "마감됨";
  if (sec < 60) return "곧 마감";
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return `${d ? `${d}일 ` : ""}${h ? `${h}시간 ` : ""}${m}분 남음`.replace(/^0분/, "1분");
}

/// 쉬운 말 상태. 같은 상태라도 마감이 지났는지에 따라 다르게 부른다
export function plainStatus(p, s) {
  const st = Number(p.status);
  if (st === S.Proposed) return "승인 기다리는 중";
  if (st === S.Approved || st === S.Passed) return st === S.Passed ? "가결" : "집행 대기";
  if (st === S.Timelock) return s.now < Number(p.timelockEnd) ? "이의 받는 중" : "집행 대기";
  if (st === S.Voting) return s.now < Number(p.voteEnd) ? "투표 중" : "결과 확정 대기";
  if (st === S.Frozen) return "감사 동결 · 해제 투표 중";
  if (st === S.Executed) return "집행됨";
  return "부결·취소";
}

/// 내가 지금 할 수 있고 아직 안 한 일. mine = { voted: Set<id>, challenged: Set<id> }
export function todos(proposals, s, mine) {
  const out = [];
  if (s.phase === 3 && s.isPayer && !s.claimed && s.now < Number(s.claimDeadline)) {
    out.push({ kind: "claim", deadline: Number(s.claimDeadline) });
  }
  if (!s.isPayer) return out;
  for (const p of proposals) {
    const st = Number(p.status);
    if ((st === S.Voting || st === S.Frozen) && s.now < Number(p.voteEnd) && !mine.voted.has(p.id)) {
      out.push({ kind: "vote", p, deadline: Number(p.voteEnd) });
    } else if (st === S.Timelock && s.now < Number(p.timelockEnd) && !mine.challenged.has(p.id)) {
      out.push({ kind: "challenge", p, deadline: Number(p.timelockEnd) });
    }
  }
  return out.sort((a, b) => a.deadline - b.deadline);
}

/// 첫 화면: 지갑이 없으면(교수님이 MetaMask 없이 접속) 단계 안내 대신 읽기 전용 홈을 바로 보여 준다
export const startView = ({ account, st, browse }) => (!account || browse || st.current >= 3 ? "home" : "steps");

/// 블록 탐색기 링크. 로컬 체인은 탐색기가 없어 null
export const explorerUrl = (chainId, kind, value) =>
  Number(chainId) === 11155111 ? `https://sepolia.etherscan.io/${kind}/${value}` : null;
