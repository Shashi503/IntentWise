import { useMemo, useState } from "react";
import { ChevronDown, Clock3, Plus, Sparkles, Trash2 } from "lucide-react";
import { blocksStore } from "./lib/blocks";
import type { NewBlock, TimeBlock } from "./types";

const blank = (): NewBlock => ({ currentSituation: "", intent: "" });
const tone = (score: number | null) => score === null ? "open" : score >= 8 ? "green" : score >= 4 ? "yellow" : "red";
const time = (value: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));
const duration = (minutes: number | null) => !minutes ? "In progress" : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ""}`;

export default function App() {
  const [blocks, setBlocks] = useState<TimeBlock[]>(blocksStore.list);
  const [showForm, setShowForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [next, setNext] = useState<NewBlock>(blank);
  const [happened, setHappened] = useState("");
  const [score, setScore] = useState(8);
  const [lostReason, setLostReason] = useState("");
  const openBlock = blocks.find(block => !block.endTime);
  const completed = blocks.filter(block => block.executionScore !== null);
  const average = useMemo(() => completed.length ? completed.reduce((total, block) => total + (block.executionScore || 0), 0) / completed.length : null, [completed]);
  const longest = useMemo(() => completed.reduce((best, block) => Math.max(best, block.durationMinutes || 0), 0), [completed]);

  const begin = () => { setNext(blank()); setHappened(""); setLostReason(""); setScore(8); setShowForm(true); };
  const save = () => {
    if (!next.currentSituation.trim() || !next.intent.trim()) return;
    setBlocks(blocksStore.start(next, openBlock ? { whatHappened: happened, executionScore: score, lostPointsReason: lostReason } : undefined));
    setShowForm(false);
  };
  return <main className="shell">
    <aside><div className="brand"><span><Sparkles size={17}/></span>intent</div><button className="new" onClick={begin}><Plus size={17}/> New time block</button><div className="nav active"><Clock3 size={17}/> Timeline</div><p className="aside-note">Make promises.<br/>Keep promises.</p></aside>
    <section className="content">
      <header><div><p className="eyebrow">PERSONAL EXECUTION JOURNAL</p><h1>Today</h1></div><button className="subtle" onClick={begin}>Create time block</button></header>
      <section className="summary">
        <div><span>Today's Intent Score</span><strong>{average === null ? "—" : `${Math.round(average * 10)}%`}</strong></div>
        <div><span>Average Execution</span><strong>{average === null ? "—" : `${average.toFixed(1)}/10`}</strong></div>
        <div><span>Longest Block</span><strong>{longest ? duration(longest) : "—"}</strong></div>
        <div><span>Time Blocks</span><strong>{blocks.length}</strong></div>
      </section>
      {openBlock && <div className="active-intent"><span>Current Intent</span><p>{openBlock.intent}</p><button onClick={begin}>Close & start next block</button></div>}
      <div className="heading"><h2>Your timeline</h2><span>{blocks.length ? `${blocks.length} block${blocks.length === 1 ? "" : "s"}` : ""}</span></div>
      <div className="timeline">{blocks.length === 0 ? <div className="empty"><Sparkles size={22}/><h2>Begin with an intent.</h2><p>Capture where you are and what you intend to do next.</p><button className="primary" onClick={begin}>Create first time block</button></div> : blocks.map(block => <article className={`block ${tone(block.executionScore)}`} key={block.id}>
        <div className="time-range"><span>{time(block.startTime)}</span><i/><b>{block.endTime ? time(block.endTime) : "Now"}</b><em>{duration(block.durationMinutes)}</em></div>
        <button className="block-main" onClick={() => setExpanded(expanded === block.id ? null : block.id)}><span className="label">INTENT</span><h3>{block.intent}</h3><p className="situation">{block.currentSituation}</p>{block.executionScore !== null && <span className={`badge ${tone(block.executionScore)}`}>Execution {block.executionScore}/10</span>}<ChevronDown size={16} className={expanded === block.id ? "rotated" : ""}/></button>
        {expanded === block.id && <div className="details"><div><span>WHAT HAPPENED</span><p>{block.whatHappened || "No reflection recorded."}</p></div>{block.lostPointsReason && <div><span>LOST POINTS BECAUSE</span><p>{block.lostPointsReason}</p></div>}<button className="delete" onClick={() => setBlocks(blocksStore.remove(block.id))}><Trash2 size={14}/> Remove block</button></div>}
      </article>)}</div>
    </section>
    {showForm && <div className="overlay" role="dialog" aria-modal="true"><section className="modal"><button className="close" aria-label="Close" onClick={() => setShowForm(false)}>×</button><p className="eyebrow">{openBlock ? "CLOSE & CONTINUE" : "START YOUR DAY"}</p><h2>{openBlock ? "Close one promise. Make the next." : "What is your intent?"}</h2>
      {openBlock && <div className="close-section"><span className="label">PREVIOUS INTENT</span><p className="previous">{openBlock.intent}</p><label>What actually happened?<textarea autoFocus value={happened} onChange={event => setHappened(event.target.value)} placeholder="A short, honest reflection." /></label><label>How well did you execute your Intent?<div className={`slider-value ${tone(score)}`}>{score}<small>/10</small></div><input className={tone(score)} type="range" min="1" max="10" value={score} onChange={event => setScore(Number(event.target.value))}/><div className="scale"><span>1</span><span>5</span><span>10</span></div></label>{score < 10 && <label>Lost points because... <small>Optional</small><input value={lostReason} onChange={event => setLostReason(event.target.value)} placeholder="For example: missed the bus"/></label>}</div>}
      <div className="start-section"><span className="section-title">{openBlock ? "START NEW TIME BLOCK" : "YOUR FIRST TIME BLOCK"}</span><label>Current Situation<input value={next.currentSituation} onChange={event => setNext({ ...next, currentSituation: event.target.value })} placeholder="Where are you right now?" /></label><label>Intent<textarea value={next.intent} onChange={event => setNext({ ...next, intent: event.target.value })} placeholder="What do you intend to do before your next block?" /></label></div><button className="primary save" onClick={save} disabled={!next.currentSituation.trim() || !next.intent.trim()}>{openBlock ? "Save & Start New Time Block" : "Start Time Block"}</button>
    </section></div>}
  </main>;
}
