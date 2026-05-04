import { useState, useEffect, useRef, useCallback } from "react";

// ── Palette ──────────────────────────────────────────────────────────────────
const C = {
  bg: "#F7F6F2",
  surface: "#FFFFFF",
  border: "#E2DDD6",
  borderLight: "#EEEBE5",
  text: "#1A1714",
  sub: "#6B6560",
  muted: "#A09892",
  high: { bg: "#FDF0ED", text: "#8B3020", badge: "#E8C4BB" },
  med:  { bg: "#FDF6EC", text: "#7A4A08", badge: "#EDD9AE" },
  low:  { bg: "#EEF5E7", text: "#3A6010", badge: "#C3DFA0" },
  blue: { bg: "#EBF3FB", text: "#0D4A8C", border: "#B8D5F5" },
  accent: "#1A1714",
};

const FONT_HEADING = "'DM Serif Display', serif";
const FONT_BODY    = "'DM Sans', sans-serif";
const FONT_MONO    = "'DM Mono', monospace";

// ── Helpers ──────────────────────────────────────────────────────────────────
const HISTORY_KEY = "ca_history_v3";
const getHistory  = () => { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; } };
const saveHistory = (l) => { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(l.slice(0, 20))); } catch {} };

async function readFileText(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) return file.text();
  if (name.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const r = await window.mammoth.extractRawText({ arrayBuffer: buf });
    return r.value;
  }
  if (name.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    let t = "";
    for (let i = 1; i <= Math.min(pdf.numPages, 20); i++) {
      const page = await pdf.getPage(i);
      const c = await page.getTextContent();
      t += c.items.map((x) => x.str).join(" ") + "\n";
    }
    return t;
  }
  return file.text();
}

function loadScripts(urls) {
  return Promise.all(
    urls.map(
      (url) =>
        new Promise((res) => {
          if (document.querySelector(`script[src="${url}"]`)) return res();
          const s = document.createElement("script");
          s.src = url; s.onload = res; document.head.appendChild(s);
        })
    )
  );
}

// ── Tiny Components ──────────────────────────────────────────────────────────
function RiskBadge({ risk }) {
  const map = { high: ["고위험", C.high], medium: ["중위험", C.med], low: ["저위험", C.low] };
  const [label, col] = map[risk] || map.low;
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 99,
      background: col.badge, color: col.text, fontFamily: FONT_BODY, letterSpacing: "0.02em" }}>
      {label}
    </span>
  );
}

function Toast({ msg }) {
  return msg ? (
    <div style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
      background: C.text, color: "#fff", padding: "10px 20px", borderRadius: 10,
      fontSize: 13, fontFamily: FONT_BODY, zIndex: 999, pointerEvents: "none",
      boxShadow: "0 4px 20px rgba(0,0,0,0.18)" }}>
      {msg}
    </div>
  ) : null;
}

function UploadZone({ label, labelColor, file, onChange }) {
  const [hover, setHover] = useState(false);
  const ref = useRef();
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "1.2rem" }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: labelColor, textTransform: "uppercase",
        letterSpacing: "0.08em", marginBottom: 10, fontFamily: FONT_BODY }}>
        {label}
      </div>
      <div onClick={() => ref.current.click()}
        onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        style={{ border: `1.5px dashed ${hover ? C.sub : C.border}`, borderRadius: 10,
          padding: "1.4rem 1rem", textAlign: "center", cursor: "pointer",
          background: hover ? "#F2EFE9" : "transparent", transition: "all 0.15s" }}>
        <input ref={ref} type="file" accept=".pdf,.docx,.txt"
          style={{ display: "none" }} onChange={(e) => onChange(e.target.files[0])} />
        <div style={{ fontSize: 13, color: file ? C.text : C.sub, fontFamily: FONT_BODY, fontWeight: file ? 500 : 400 }}>
          {file ? `✓ ${file.name}` : "클릭하여 파일 선택"}
        </div>
        {!file && <div style={{ fontSize: 11, color: C.muted, marginTop: 4, fontFamily: FONT_BODY }}>PDF, DOCX 지원</div>}
      </div>
    </div>
  );
}

// ── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState("form"); // form | history | result
  const [stdFile, setStdFile] = useState(null);
  const [revFile, setRevFile] = useState(null);
  const [clientName, setClientName] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadMsg, setLoadMsg] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [activeClient, setActiveClient] = useState("");
  const [activeTab, setActiveTab] = useState("summary");
  const [openDiffs, setOpenDiffs] = useState({});
  const [history, setHistory] = useState([]);
  const [toast, setToast] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scriptsReady, setScriptsReady] = useState(false);

  useEffect(() => {
    loadScripts([
      "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js",
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
    ]).then(() => {
      if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      setScriptsReady(true);
    });
    // check share param
    try {
      const p = new URLSearchParams(window.location.search);
      const s = p.get("share");
      if (s) {
        const payload = JSON.parse(decodeURIComponent(atob(s)));
        setResult(payload.result); setActiveClient(payload.client || "");
        setView("result"); showToast("공유된 분석 결과를 불러왔습니다");
      }
    } catch {}
  }, []);

  useEffect(() => { setHistory(getHistory()); }, [view]);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };

  async function analyze() {
    if (!stdFile || !revFile || !scriptsReady) return;
    setError(""); setLoading(true);
    const msgs = ["계약서 텍스트 추출 중…", "조항별 비교 분석 중…", "법률 리스크 평가 중…", "자문 의견 생성 중…"];
    let mi = 0; setLoadMsg(msgs[0]);
    const iv = setInterval(() => { setLoadMsg(msgs[Math.min(++mi, msgs.length - 1)]); }, 3500);
    try {
      const [std, rev] = await Promise.all([readFileText(stdFile), readFileText(revFile)]);
      const client = clientName.trim() || "미입력";
      const prompt = `당신은 SaaS 계약 전문 법률 자문 AI입니다.
아래 두 계약서를 비교하여 JSON 형식으로만 응답하세요. 마크다운 코드블록 없이 순수 JSON만 출력하세요.

[표준 계약서]
${std.slice(0, 4000)}

[고객사 수정본]
${rev.slice(0, 4000)}

다음 JSON 구조로 응답:
{
  "overall_advice": "영업팀장을 위한 전체 협상 전략 조언 (한국어, 4-5문장)",
  "high_count": 숫자,
  "med_count": 숫자,
  "low_count": 숫자,
  "changes": [
    {
      "clause": "조항명",
      "risk": "high|medium|low",
      "original": "원본 내용 요약",
      "revised": "수정된 내용 요약",
      "advice": "이 조항에 대한 법률 자문 (한국어, 2-3문장)"
    }
  ],
  "legal_memo": "영업팀장을 위한 전문 법률 자문 메모 (한국어, 단락 형식으로 상세하게)"
}`;

      const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error("API 키가 설정되지 않았습니다. Vercel 환경변수를 확인하세요.");

      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 2000,
          messages: [{ role: "user", content: prompt }] }),
      });
      const data = await resp.json();
      const raw = data.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());

      // save history
      const newItem = { id: Date.now(), client, date: new Date().toLocaleDateString("ko-KR"),
        high: parsed.high_count || 0, med: parsed.med_count || 0, low: parsed.low_count || 0, result: parsed };
      const list = [newItem, ...getHistory()];
      saveHistory(list); setHistory(list);

      setResult(parsed); setActiveClient(client);
      setActiveTab("summary"); setOpenDiffs({});
      clearInterval(iv); setLoading(false); setView("result");
    } catch (e) {
      clearInterval(iv); setLoading(false);
      setError("분석 중 오류가 발생했습니다: " + e.message);
    }
  }

  function loadFromHistory(item) {
    setResult(item.result); setActiveClient(item.client);
    setActiveTab("summary"); setOpenDiffs({}); setView("result");
    showToast(`${item.client} 분석 결과를 불러왔습니다`);
  }

  function deleteFromHistory(id) {
    const next = history.filter((h) => h.id !== id);
    saveHistory(next); setHistory(next); showToast("삭제되었습니다");
  }

  // PDF
  function downloadPDF() {
    if (!result) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, M = 18;
    const safe = (s) => (s || "").replace(/[^\x00-\x7E\uAC00-\uD7A3\u3130-\u318F]/g, "");
    const wrap = (text, x, y, maxW, lh) => {
      const words = safe(text).split(" "); let line = "", lines = [];
      for (const w of words) {
        const t = line ? line + " " + w : w;
        if (doc.getTextWidth(t) > maxW) { lines.push(line); line = w; } else line = t;
      }
      if (line) lines.push(line);
      lines.forEach((l, i) => doc.text(l, x, y + i * lh));
      return y + lines.length * lh;
    };
    let y = 20;
    doc.setFillColor(26, 23, 20); doc.rect(0, 0, W, 42, "F");
    doc.setTextColor(255, 255, 255); doc.setFontSize(17); doc.setFont("helvetica", "bold");
    doc.text("Contract Analysis Report", M, 18);
    doc.setFontSize(9); doc.setFont("helvetica", "normal");
    doc.text(`${activeClient}  |  ${new Date().toLocaleDateString("ko-KR")}`, M, 27);
    doc.text("AI Legal Advisor", M, 34);
    y = 54;
    doc.setTextColor(30, 30, 30); doc.setFontSize(11); doc.setFont("helvetica", "bold");
    doc.text("Summary", M, y); y += 8;
    [["High Risk", result.high_count || 0, [139, 48, 32]], ["Med Risk", result.med_count || 0, [122, 74, 8]], ["Low Risk", result.low_count || 0, [58, 96, 16]]].forEach(([lbl, val, col], i) => {
      const cx = M + i * 58;
      doc.setFillColor(...col); doc.roundedRect(cx, y, 52, 18, 2, 2, "F");
      doc.setTextColor(255, 255, 255); doc.setFontSize(15); doc.setFont("helvetica", "bold");
      doc.text(String(val), cx + 8, y + 12);
      doc.setFontSize(8); doc.setFont("helvetica", "normal"); doc.text(lbl, cx + 20, y + 12);
    });
    y += 26; doc.setTextColor(50, 50, 50); doc.setFontSize(9); doc.setFont("helvetica", "normal");
    y = wrap(result.overall_advice || "", M, y, W - M * 2, 5.5); y += 8;
    if (result.changes?.length) {
      doc.setFontSize(11); doc.setFont("helvetica", "bold"); doc.setTextColor(30, 30, 30);
      doc.text("Changes by Clause", M, y); y += 7;
      for (const c of result.changes) {
        if (y > 258) { doc.addPage(); y = 20; }
        const rc = c.risk === "high" ? [139,48,32] : c.risk === "medium" ? [122,74,8] : [58,96,16];
        doc.setFillColor(...rc); doc.roundedRect(M, y, 20, 5.5, 1, 1, "F");
        doc.setTextColor(255,255,255); doc.setFontSize(7); doc.setFont("helvetica","bold");
        doc.text(c.risk === "high" ? "HIGH" : c.risk === "medium" ? "MED" : "LOW", M+2, y+4);
        doc.setTextColor(30,30,30); doc.setFontSize(9); doc.setFont("helvetica","bold");
        doc.text(safe(c.clause), M+23, y+4); y += 9;
        doc.setFontSize(8); doc.setFont("helvetica","normal");
        doc.setTextColor(100,30,30); y = wrap("원본: " + (c.original||""), M+2, y, W-M*2-4, 5);
        doc.setTextColor(30,100,30); y = wrap("수정: " + (c.revised||""), M+2, y+1, W-M*2-4, 5);
        doc.setTextColor(10,60,140); y = wrap("자문: " + (c.advice||""), M+2, y+1, W-M*2-4, 5);
        y += 6; doc.setDrawColor(220,220,220); doc.line(M, y-3, W-M, y-3);
      }
    }
    if (result.legal_memo) {
      if (y > 240) { doc.addPage(); y = 20; }
      doc.setFontSize(11); doc.setFont("helvetica","bold"); doc.setTextColor(30,30,30);
      doc.text("Legal Memo", M, y); y += 7;
      doc.setFontSize(8); doc.setFont("helvetica","normal"); doc.setTextColor(50,50,50);
      for (const line of safe(result.legal_memo).split("\n")) {
        if (y > 270) { doc.addPage(); y = 20; }
        y = wrap(line, M, y, W-M*2, 5); y += 2;
      }
    }
    const fname = `${activeClient !== "미입력" ? activeClient + "_" : ""}계약서분석_${new Date().toLocaleDateString("ko-KR").replace(/\./g,"")}.pdf`;
    doc.save(fname); showToast("PDF 다운로드 완료");
  }

  // Share
  function getShareUrl() {
    const payload = { client: activeClient, date: new Date().toLocaleDateString("ko-KR"), result };
    const encoded = btoa(encodeURIComponent(JSON.stringify(payload)));
    return window.location.href.split("?")[0] + "?share=" + encoded;
  }
  function copyLink() {
    navigator.clipboard.writeText(getShareUrl()).then(() => {
      setCopied(true); showToast("링크가 클립보드에 복사되었습니다");
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // ── Styles ──────────────────────────────────────────────────────────────────
  const S = {
    wrap: { fontFamily: FONT_BODY, background: C.bg, minHeight: "100vh", padding: "0 0 60px" },
    header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between",
      padding: "1.5rem 0 1rem", borderBottom: `1px solid ${C.border}`, marginBottom: "1.5rem" },
    title: { fontSize: 22, fontWeight: 700, color: C.text, fontFamily: FONT_HEADING, letterSpacing: "-0.02em" },
    sub: { fontSize: 13, color: C.sub, marginTop: 4 },
    hdrBtn: (active) => ({ padding: "6px 14px", fontSize: 12, fontWeight: 500, border: `1px solid ${C.border}`,
      borderRadius: 8, background: active ? C.text : C.surface, color: active ? "#fff" : C.sub,
      cursor: "pointer", transition: "all 0.15s", fontFamily: FONT_BODY }),
    input: { width: "100%", padding: "9px 13px", fontSize: 13, border: `1px solid ${C.border}`,
      borderRadius: 9, background: C.surface, color: C.text, fontFamily: FONT_BODY, outline: "none" },
    analyzeBtn: (disabled) => ({ width: "100%", padding: "13px", background: disabled ? "#CCC" : C.text,
      color: "#fff", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 600,
      cursor: disabled ? "not-allowed" : "pointer", fontFamily: FONT_BODY, marginBottom: "1.25rem",
      transition: "opacity 0.15s" }),
    resultCard: { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" },
    toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "10px 16px", background: "#F2EFE9", borderBottom: `1px solid ${C.border}` },
    toolBtn: (hover) => ({ padding: "5px 11px", fontSize: 12, border: `1px solid ${C.border}`,
      borderRadius: 8, background: hover ? "#1A1714" : C.surface, color: hover ? "#fff" : C.sub,
      cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: FONT_BODY,
      fontWeight: 500, transition: "all 0.15s" }),
    tabBar: { display: "flex", borderBottom: `1px solid ${C.border}` },
    tabBtn: (active) => ({ padding: "10px 18px", fontSize: 13, fontWeight: active ? 600 : 400,
      color: active ? C.text : C.sub, background: "transparent", border: "none", cursor: "pointer",
      borderBottom: active ? `2.5px solid ${C.text}` : "2.5px solid transparent",
      transition: "all 0.15s", fontFamily: FONT_BODY }),
    tabContent: { padding: "1.25rem" },
    summaryGrid: { display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginBottom: "1.25rem" },
    summaryCard: (col) => ({ background: col.bg, borderRadius: 10, padding: "1rem", textAlign: "center",
      border: `1px solid ${col.badge}` }),
    diffItem: { border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 10, overflow: "hidden" },
    diffHeader: { display: "flex", alignItems: "center", gap: 8, padding: "10px 13px",
      background: "#F7F6F2", cursor: "pointer" },
    diffBody: { padding: 13, borderTop: `1px solid ${C.borderLight}` },
    diffGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 },
    diffText: (variant) => ({ fontSize: 12, lineHeight: 1.7, padding: "8px 10px", borderRadius: 8,
      color: C.text, background: variant === "orig" ? "#FDF2F0" : "#EEF5E7",
      border: `1px solid ${variant === "orig" ? "#F0C4BB" : "#C3DFA0"}` }),
    adviceBox: { background: C.blue.bg, border: `1px solid ${C.blue.border}`, borderRadius: 8,
      padding: "10px 12px", fontSize: 12, color: C.blue.text, lineHeight: 1.7 },
    historyItem: { display: "flex", alignItems: "center", gap: 10, padding: "12px 14px",
      border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 8, cursor: "pointer",
      background: C.surface, transition: "background 0.12s" },
    modal: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "center" },
    modalBox: { background: C.surface, borderRadius: 16, border: `1px solid ${C.border}`,
      padding: "1.75rem", width: "100%", maxWidth: 420, boxShadow: "0 8px 40px rgba(0,0,0,0.15)" },
  };

  const [toolHover, setToolHover] = useState({});
  const th = (k) => ({ onMouseEnter: () => setToolHover(p => ({...p,[k]:true})), onMouseLeave: () => setToolHover(p => ({...p,[k]:false})) });

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div style={S.wrap}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;500;600&family=DM+Mono&display=swap" rel="stylesheet" />

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 20px" }}>

        {/* Header */}
        <div style={S.header}>
          <div>
            <div style={S.title}>계약서 비교 & 법률 자문</div>
            <div style={S.sub}>표준 계약서와 고객사 수정본을 비교 분석합니다</div>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button style={S.hdrBtn(view === "form")} onClick={() => setView("form")}>+ 새 분석</button>
            <button style={S.hdrBtn(view === "history")} onClick={() => setView(v => v === "history" ? "form" : "history")}>히스토리</button>
            {result && <button style={S.hdrBtn(view === "result")} onClick={() => setView("result")}>결과 보기</button>}
          </div>
        </div>

        {/* ── History View ── */}
        {view === "history" && (
          <div>
            {history.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: C.muted, fontSize: 14 }}>저장된 분석 히스토리가 없습니다.</div>
            ) : history.map((item) => (
              <div key={item.id} style={S.historyItem} onClick={() => loadFromHistory(item)}>
                <div style={{ width: 38, height: 38, borderRadius: 9, background: "#F2EFE9",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  📄
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{item.client}</div>
                  <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{item.date}</div>
                  <div style={{ display: "flex", gap: 5, marginTop: 5 }}>
                    <RiskBadge risk="high" /><span style={{ fontSize: 11, color: C.high.text }}>{item.high}</span>
                    <RiskBadge risk="medium" /><span style={{ fontSize: 11, color: C.med.text }}>{item.med}</span>
                    <RiskBadge risk="low" /><span style={{ fontSize: 11, color: C.low.text }}>{item.low}</span>
                  </div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); deleteFromHistory(item.id); }}
                  style={{ padding: "4px 10px", fontSize: 11, border: `1px solid ${C.border}`, borderRadius: 7,
                    background: "transparent", color: C.muted, cursor: "pointer" }}>삭제</button>
              </div>
            ))}
          </div>
        )}

        {/* ── Form View ── */}
        {view === "form" && (
          <div>
            <div style={{ marginBottom: "1rem" }}>
              <div style={{ fontSize: 12, color: C.sub, marginBottom: 6, fontWeight: 500 }}>고객사명 (히스토리 저장용)</div>
              <input style={S.input} placeholder="예: 삼성전자, 카카오 등"
                value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: "1.25rem" }}>
              <UploadZone label="표준 계약서 (원본)" labelColor="#0C447C" file={stdFile} onChange={setStdFile} />
              <UploadZone label="고객사 수정본" labelColor="#8B3020" file={revFile} onChange={setRevFile} />
            </div>
            {error && (
              <div style={{ background: "#FDF0ED", border: `1px solid #F0C4BB`, borderRadius: 9,
                padding: "10px 14px", fontSize: 13, color: C.high.text, marginBottom: "1rem" }}>
                {error}
              </div>
            )}
            {loading ? (
              <div style={{ textAlign: "center", padding: "2rem" }}>
                <div style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 12 }}>
                  {[0,1,2].map(i => (
                    <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: C.sub,
                      animation: "bounce 1s infinite", animationDelay: `${i*0.15}s` }} />
                  ))}
                </div>
                <div style={{ fontSize: 13, color: C.sub }}>{loadMsg}</div>
                <style>{`@keyframes bounce{0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-7px)}}`}</style>
              </div>
            ) : (
              <button style={S.analyzeBtn(!stdFile || !revFile || !scriptsReady)}
                disabled={!stdFile || !revFile || !scriptsReady} onClick={analyze}>
                분석 시작
              </button>
            )}
          </div>
        )}

        {/* ── Result View ── */}
        {view === "result" && result && (
          <div style={S.resultCard}>
            {/* Toolbar */}
            <div style={S.toolbar}>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{activeClient || "분석 결과"}</div>
              <div style={{ display: "flex", gap: 6 }}>
                <button style={S.toolBtn(toolHover.pdf)} {...th("pdf")} onClick={downloadPDF}>
                  ↓ PDF 다운로드
                </button>
                <button style={S.toolBtn(toolHover.share)} {...th("share")} onClick={() => setShareOpen(true)}>
                  ↗ 공유 링크
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div style={S.tabBar}>
              {["summary","diff","advice"].map((t) => (
                <button key={t} style={S.tabBtn(activeTab === t)} onClick={() => setActiveTab(t)}>
                  {t === "summary" ? "요약" : t === "diff" ? "조항별 비교" : "법률 자문"}
                </button>
              ))}
            </div>

            <div style={S.tabContent}>
              {/* Summary */}
              {activeTab === "summary" && (
                <>
                  <div style={S.summaryGrid}>
                    {[["고위험 변경", result.high_count||0, C.high], ["중위험 변경", result.med_count||0, C.med], ["저위험 변경", result.low_count||0, C.low]].map(([lbl, val, col]) => (
                      <div key={lbl} style={S.summaryCard(col)}>
                        <div style={{ fontSize: 30, fontWeight: 700, color: col.text, fontFamily: FONT_HEADING }}>{val}</div>
                        <div style={{ fontSize: 12, color: col.text, opacity: 0.7, marginTop: 3 }}>{lbl}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ background: "#F7F6F2", borderRadius: 10, padding: "1rem 1.25rem",
                    fontSize: 13, color: C.text, lineHeight: 1.9 }}>
                    {result.overall_advice}
                  </div>
                </>
              )}

              {/* Diff */}
              {activeTab === "diff" && (result.changes||[]).map((c, i) => (
                <div key={i} style={S.diffItem}>
                  <div style={S.diffHeader} onClick={() => setOpenDiffs(p => ({...p,[i]:!p[i]}))}>
                    <RiskBadge risk={c.risk} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>{c.clause}</span>
                    <span style={{ fontSize: 16, color: C.muted }}>{openDiffs[i] ? "−" : "+"}</span>
                  </div>
                  {openDiffs[i] && (
                    <div style={S.diffBody}>
                      <div style={S.diffGrid}>
                        <div>
                          <div style={{ fontSize: 11, color: C.muted, marginBottom: 5 }}>표준 계약서</div>
                          <div style={S.diffText("orig")}>{c.original}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 11, color: C.muted, marginBottom: 5 }}>고객사 수정본</div>
                          <div style={S.diffText("rev")}>{c.revised}</div>
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: C.muted, marginBottom: 5 }}>법률 자문</div>
                      <div style={S.adviceBox}>{c.advice}</div>
                    </div>
                  )}
                </div>
              ))}

              {/* Advice */}
              {activeTab === "advice" && (
                <div style={{ fontSize: 13, lineHeight: 1.9, color: C.text, whiteSpace: "pre-wrap" }}>
                  {result.legal_memo}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Share Modal */}
      {shareOpen && (
        <div style={S.modal} onClick={() => setShareOpen(false)}>
          <div style={S.modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 17, fontWeight: 700, color: C.text, fontFamily: FONT_HEADING, marginBottom: 4 }}>공유 링크 생성</div>
            <div style={{ fontSize: 13, color: C.sub, marginBottom: "1.25rem" }}>팀원들이 분석 결과를 열람할 수 있습니다</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input readOnly value={getShareUrl()} style={{ ...S.input, fontFamily: FONT_MONO, fontSize: 11, background: "#F7F6F2" }} />
              <button onClick={copyLink} style={{ padding: "8px 14px", fontSize: 12, fontWeight: 600, border: `1px solid ${C.border}`,
                borderRadius: 9, background: copied ? "#EEF5E7" : C.text, color: copied ? C.low.text : "#fff",
                cursor: "pointer", whiteSpace: "nowrap", fontFamily: FONT_BODY }}>
                {copied ? "복사됨" : "복사"}
              </button>
            </div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 10, lineHeight: 1.7 }}>
              ※ 민감 정보가 URL에 포함됩니다. 내부 팀원 공유용으로만 사용하세요.
            </div>
            <button onClick={() => setShareOpen(false)} style={{ width: "100%", marginTop: "1rem", padding: 9,
              fontSize: 13, border: `1px solid ${C.border}`, borderRadius: 9, background: "transparent",
              color: C.sub, cursor: "pointer", fontFamily: FONT_BODY }}>닫기</button>
          </div>
        </div>
      )}

      <Toast msg={toast} />
    </div>
  );
}
