import React, { useEffect, useState } from "react";
import { PHASES, cfg, date, explorer, short, won } from "../chain.js";

/// 주소·거래를 Etherscan 링크로 (로컬이면 글자만)
export function Ex({ kind, value, children }) {
  const url = explorer(kind, value);
  const text = children ?? (kind === "address" ? short(value) : `${value.slice(0, 8)}…`);
  return url ? <a className="mono" href={url} target="_blank" rel="noreferrer">{text}</a> : <span className="mono">{text}</span>;
}

export default function Dashboard({ c, s }) {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    // 이벤트 로그가 곧 공개 장부다
    Promise.all([c.DuesSafe.queryFilter("*", cfg.deployBlock ?? 0), c.Election.queryFilter("*", cfg.deployBlock ?? 0)]).then(([a, b]) =>
      setLogs([...a, ...b].sort((x, y) => x.blockNumber - y.blockNumber || x.index - y.index).reverse()))
      .catch(() => setLogs(null)); // 공개 RPC가 조회를 거절해도 나머지 화면은 그대로
  }, [c]);
  const fmt = (l) => (l.args ? l.args.map((x) => (typeof x === "string" && x.startsWith("0x") && x.length === 42 ? short(x) : String(x))).join(", ") : "");
  return (
    <>
      <section>
        <h2>금고 상태</h2>
        <dl>
          <dt>단계</dt><dd>{PHASES[s.phase]}</dd>
          <dt>잔액</dt><dd>{won(s.balance)}</dd>
          <dt>납부자 수</dt><dd>{String(s.payerCount)}명 (모금 총액 {won(s.totalRaised)})</dd>
          <dt>환불 마감</dt><dd>{date(s.refundableUntil)}</dd>
          <dt>임기 종료</dt><dd>{date(s.termEnd)}</dd>
          <dt>체인 현재 시각</dt><dd>{date(s.now)}</dd>
          <dt>회장 / 부회장 / 재정국장</dt><dd><Ex kind="address" value={s.president} /> / <Ex kind="address" value={s.vicePresident} /> / <Ex kind="address" value={s.treasurer} /></dd>
          <dt>감사</dt><dd><Ex kind="address" value={s.auditor} /></dd>
          <dt>컨트랙트</dt><dd>{Object.entries(cfg.addresses).map(([n, a]) => <span key={n}>{n} <Ex kind="address" value={a} /><br /></span>)}</dd>
          {s.dissolved && <><dt>해산 환급</dt><dd>1인 {won(s.dissolveShare)}, 청구 기한 {date(s.claimDeadline)}</dd></>}
        </dl>
      </section>
      <section>
        <h2>이력 (이벤트 로그)</h2>
        {logs === null && <p><small>이력을 불러오지 못했습니다 (RPC 조회 제한). 새로고침해 보세요.</small></p>}
        <table>
          <thead><tr><th>블록</th><th>컨트랙트</th><th>이벤트</th><th>내용</th><th>거래</th></tr></thead>
          <tbody>
            {(logs ?? []).map((l) => (
              <tr key={`${l.blockNumber}-${l.index}`}>
                <td>{l.blockNumber}</td>
                <td>{l.address === c.DuesSafe.target ? "금고" : "선거"}</td>
                <td>{l.fragment?.name ?? "?"}</td>
                <td className="mono">{fmt(l)}</td>
                <td><Ex kind="tx" value={l.transactionHash} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
