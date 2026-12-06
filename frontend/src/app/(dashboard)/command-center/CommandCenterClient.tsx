'use client';
import React,{useEffect,useMemo,useState} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {Activity,Bot,BrainCircuit,LineChart,Clock3,Database,Radar,ShieldCheck,Wallet,Zap,Cpu,Play,Square,RotateCcw,ArrowUpRight} from 'lucide-react';
import {api} from '@/lib/api';
import {useAgents,useAgentChats} from '@/hooks/useApi';
import {useDataStore} from '@/store';
import type {Snapshot,PerformanceMetrics,AgentPerformance} from '@/types';
import type {SystemEvent,ScannerStatus} from '@/lib/api';
import './command-centre.css';

const SpiderHive=dynamic(()=>import('@/components/SpiderHive/SpiderHive').then(m=>m.SpiderHive),{ssr:false,loading:()=> <div className="hc-loading">INITIALISING HIVE TOPOLOGY</div>});

const fmt=(v:unknown,d=3)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString(undefined,{maximumFractionDigits:d}):'—';
const short=(s:string)=>s.length>13?s.slice(0,5)+'…'+s.slice(-5):s;
const ago=(s?:string)=>{if(!s)return '—';const ms=Date.now()-new Date(s).getTime();return !Number.isFinite(ms)?'—':ms<60000?Math.max(1,Math.floor(ms/1000))+'s':ms<3600000?Math.floor(ms/60000)+'m':Math.floor(ms/3600000)+'h';};
const sol=(v:number|null|undefined)=>v==null?'—':(v>0?'+':'')+v.toFixed(4)+' SOL';

type Telemetry={snapshots:Snapshot[];events:SystemEvent[];metrics:PerformanceMetrics|null;agentStats:AgentPerformance[];scanner:ScannerStatus|null;ready:Awaited<ReturnType<typeof api.getSystemReadiness>>|null};
const EMPTY:Telemetry={snapshots:[],events:[],metrics:null,agentStats:[],scanner:null,ready:null};

function Status({value}:{value:string}){return <span className={'hc-status hc-'+value.toLowerCase()}><i/>{value.toUpperCase()}</span>}

function AdvancedPerformanceChart({ snapshots, solUsd, initialBalance }: { snapshots: Snapshot[]; solUsd: number | null; initialBalance: number }) {
  const [range, setRange] = useState<'1H' | '6H' | '24H' | 'ALL'>('ALL');
  const [unit, setUnit] = useState<'SOL' | 'USD'>('SOL');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    const cutoff = range === '1H' ? nowMs - 3600000 : range === '6H' ? nowMs - 6 * 3600000 : range === '24H' ? nowMs - 24 * 3600000 : 0;
    const pts = snapshots
      .map(s => ({ ts: Date.parse(s.ts || ''), val: s.equity ?? (s.balance + (s.pnl || 0)) }))
      .filter(p => Number.isFinite(p.ts) && Number.isFinite(p.val) && p.ts >= cutoff);
    return pts.length >= 2 ? pts : snapshots.map(s => ({ ts: Date.parse(s.ts || ''), val: s.equity ?? (s.balance + (s.pnl || 0)) })).filter(p => Number.isFinite(p.val));
  }, [snapshots, range]);

  const mul = unit === 'USD' && solUsd ? solUsd : 1;
  const values = filtered.map(p => p.val * mul);
  const baseline = initialBalance * mul;

  if (values.length < 2) {
    return <div className="hc-empty" style={{ padding: '44px 16px' }}>WAITING FOR REAL PORTFOLIO SNAPSHOTS</div>;
  }

  const lo = Math.min(...values, baseline) * 0.995;
  const hi = Math.max(...values, baseline) * 1.005;
  const span = hi - lo || 1;
  const W = 640, H = 200, padL = 56, padR = 14, padT = 14, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const pts = values.map((v, i) => ({
    x: padL + (i / (values.length - 1)) * plotW,
    y: padT + plotH - ((v - lo) / span) * plotH,
    v,
    ts: filtered[i].ts,
  }));
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const baseY = padT + plotH - ((baseline - lo) / span) * plotH;
  const activePt = hoverIdx !== null && pts[hoverIdx] ? pts[hoverIdx] : pts[pts.length - 1];
  const delta = activePt.v - baseline;
  const deltaPct = baseline > 0 ? (delta / baseline) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {(['1H', '6H', '24H', 'ALL'] as const).map(tf => (
            <button key={tf} type="button" onClick={() => setRange(tf)} style={{ padding: '3px 8px', fontSize: 10, fontFamily: 'JetBrains Mono, monospace', borderRadius: 5, border: `1px solid ${range === tf ? '#a855f7' : 'rgba(168,85,247,0.2)'}`, background: range === tf ? 'rgba(168,85,247,0.22)' : 'rgba(12,8,22,0.7)', color: range === tf ? '#f3e8ff' : '#8b82a3', cursor: 'pointer' }}>{tf}</button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}>
          <span style={{ color: delta >= 0 ? '#c084fc' : '#ff718d' }}>
            {unit === 'USD' ? `$${activePt.v.toFixed(2)}` : `${activePt.v.toFixed(4)} SOL`} ({delta >= 0 ? '+' : ''}{deltaPct.toFixed(2)}%)
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['SOL', 'USD'] as const).map(u => (
              <button key={u} type="button" disabled={u === 'USD' && !solUsd} onClick={() => setUnit(u)} style={{ padding: '3px 7px', fontSize: 10, borderRadius: 5, border: `1px solid ${unit === u ? '#c084fc' : 'rgba(168,85,247,0.2)'}`, background: unit === u ? 'rgba(192,132,252,0.2)' : 'transparent', color: unit === u ? '#f5efff' : '#7a7191', cursor: u === 'USD' && !solUsd ? 'not-allowed' : 'pointer' }}>{u}</button>
            ))}
          </div>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="hc-line" style={{ width: '100%', height: 200 }} onMouseLeave={() => setHoverIdx(null)}>
        <defs>
          <linearGradient id="hc-area-adv" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t, idx) => {
          const y = padT + plotH * (1 - t);
          const val = lo + span * t;
          return (
            <g key={idx}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="rgba(168,85,247,0.14)" strokeDasharray="3 5" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fill="#7c7394" fontSize="9" fontFamily="JetBrains Mono, monospace">
                {unit === 'USD' ? `$${val.toFixed(0)}` : val.toFixed(2)}
              </text>
            </g>
          );
        })}
        <line x1={padL} x2={W - padR} y1={baseY} y2={baseY} stroke="rgba(192,132,252,0.35)" strokeDasharray="4 4" />
        <path d={`${path} L ${(W - padR).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`} fill="url(#hc-area-adv)" />
        <path d={path} fill="none" stroke="#c084fc" strokeWidth="2.4" />
        {hoverIdx !== null && <line x1={activePt.x} x2={activePt.x} y1={padT} y2={padT + plotH} stroke="rgba(216,180,254,0.45)" strokeDasharray="2 3" />}
        <circle cx={activePt.x} cy={activePt.y} r="4.5" fill="#e9d5ff" stroke="#9333ea" strokeWidth="2" />
        {pts.map((p, i) => (
          <rect key={i} x={p.x - plotW / pts.length / 2} y={padT} width={Math.max(6, plotW / pts.length)} height={plotH} fill="transparent" onMouseEnter={() => setHoverIdx(i)} />
        ))}
        <text x={padL} y={H - 6} fill="#7c7394" fontSize="9" fontFamily="JetBrains Mono, monospace">{Number.isFinite(pts[0].ts) ? new Date(pts[0].ts).toLocaleTimeString() : ''}</text>
        <text x={W - padR} y={H - 6} textAnchor="end" fill="#c084fc" fontSize="9" fontFamily="JetBrains Mono, monospace">{Number.isFinite(activePt.ts) ? new Date(activePt.ts).toLocaleTimeString() : 'LIVE'}</text>
      </svg>
    </div>
  );
}

function Panel({icon:Icon,title,meta,children,className=''}:{icon:React.ElementType,title:string,meta?:string,children:React.ReactNode,className?:string}){return <section className={'hc-panel '+className}><header><span><Icon size={15}/></span><b>{title}</b><small>{meta}</small></header>{children}</section>}

export default function CommandCenterClient(){
 const { agents: hookAgents, startAllAgents, stopAllAgents } = useAgents();
 const { agentChats } = useAgentChats();
 const tokens=useDataStore(s=>s.tokens),agents=useDataStore(s=>s.agents),decisions=useDataStore(s=>s.decisions),positions=useDataStore(s=>s.positions),config=useDataStore(s=>s.portfolioConfig),ws=useDataStore(s=>s.wsConnected),updated=useDataStore(s=>s.lastUpdate);
 const [tele,setTele]=useState<Telemetry>(EMPTY),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState('');
 useEffect(()=>{let alive=true;const load=async()=>{const r=await Promise.allSettled([api.getSnapshots(),api.getEvents(80),api.getPerformanceMetrics(),api.getAgentPerformance(),api.getScannerStatus(),api.getSystemReadiness()] as const);if(!alive)return;const t={...EMPTY};if(r[0].status==='fulfilled')t.snapshots=r[0].value;if(r[1].status==='fulfilled')t.events=r[1].value;if(r[2].status==='fulfilled')t.metrics=r[2].value;if(r[3].status==='fulfilled')t.agentStats=r[3].value;if(r[4].status==='fulfilled')t.scanner=r[4].value;if(r[5].status==='fulfilled')t.ready=r[5].value;setTele(t);const fails=r.filter(x=>x.status==='rejected').length;setError(fails===6?'Backend telemetry unavailable':fails?fails+' telemetry source(s) unavailable':'');};void load();const id=window.setInterval(()=>void load(),15000);return()=>{alive=false;window.clearInterval(id);};},[]);
 const active=agents.filter(a=>a.status!=='idle'),open=positions.filter(p=>p.status==='open'),priced=open.filter(p=>p.mark_status==='available'&&typeof p.market_value==='number'&&p.unrealized_pnl!=null),unreal=priced.reduce((s,p)=>s+(p.unrealized_pnl||0),0),invested=open.reduce((s,p)=>s+(p.sol_invested||0),0),marketValue=priced.reduce((s,p)=>s+(p.market_value||0),0),equity=config&&priced.length===open.length?config.balance+marketValue:null;
 const solUsd=tokens.find(t=>typeof t.solUsd==='number'&&t.solUsd>0)?.solUsd??null;
 const history=tele.snapshots.map(s=>s.equity??(s.balance+(s.pnl||0))).filter(Number.isFinite),selectedAgent=agents.find(a=>a.id===selected);
 const buckets=useMemo(()=>{const a=Array(12).fill(0);decisions.forEach(d=>{const i=11-Math.floor((Date.now()-new Date(d.created_at).getTime())/300000);if(i>=0&&i<12)a[i]++;});return a;},[decisions]),barMax=Math.max(1,...buckets);

 return <main className="hive-command-center hc hc-wallet-home">
 <header className="hc-dashboard-heading hc-command-heading">
  <div><small><i/> J.A.R.V.I.S. SYSTEMS <span>/</span> COMMAND DECK</small><h1>Command Center</h1><p>One operational view. Verified market data, specialist intelligence, and paper-only execution.</p></div>
  <nav aria-label="Command Center shortcuts"><Link href="/agent-hq" className="hc-dashboard-action hc-dashboard-action-primary"><BrainCircuit size={14}/> OPEN AGENT HQ <ArrowUpRight size={14}/></Link><Link href="/open-positions" className="hc-dashboard-action">POSITIONS <ArrowUpRight size={14}/></Link></nav>
 </header>
 <section className="jarvis-deck" aria-label="Jarvis command deck">
  <div className="jarvis-deck-grid" aria-hidden="true"/>
  <div className="jarvis-deck-top">
   <div className="jarvis-system-id"><span className="jarvis-brand-glyph">H</span><span><b>J.A.R.V.I.S.</b><small>HIVE INTELLIGENCE CORE · BUILD 02.06</small></span></div>
   <div className="jarvis-system-state"><i className={ws?'is-live':''}/><span>{ws?'UPLINK ESTABLISHED':'UPLINK DEGRADED'}</span><em>{tele.ready?.paperTradingOnly?'PAPER SAFETY VERIFIED':'SAFETY CHECK PENDING'}</em></div>
  </div>
  <div className="jarvis-deck-main">
   <div className="jarvis-intel">
    <small className="jarvis-overline">CENTRAL INTELLIGENCE</small>
    <h2>THE HIVE<br/><em>IS THINKING.</em></h2>
    <p>Jarvis coordinates specialist agents across discovery, threat analysis, strategy, risk, and simulated execution.</p>
    <div className="jarvis-command-links"><Link href="/hive-network"><Radar size={14}/> NETWORK MAP <ArrowUpRight size={12}/></Link><Link href="/live-chat"><Activity size={14}/> TEAM COMMS <ArrowUpRight size={12}/></Link></div>
    <div className="jarvis-feed-state"><span className={updated&&Date.now()-updated<45000?'fresh':''}/>{updated&&Date.now()-updated<45000?'DATA FEED FRESH':'AWAITING FRESH TELEMETRY'}<b>{updated?ago(new Date(updated).toISOString())+' AGO':'—'}</b></div>
   </div>
   <div className="jarvis-core" aria-label="Jarvis intelligence core visualization">
    <div className="jarvis-core-halo halo-one"/><div className="jarvis-core-halo halo-two"/><div className="jarvis-core-halo halo-three"/>
    <div className="jarvis-core-crosshair crosshair-x"/><div className="jarvis-core-crosshair crosshair-y"/>
    <div className="jarvis-core-orb"><span>H</span><i/></div>
    <div className="jarvis-core-caption"><b>JARVIS</b><small>CORE ONLINE · {active.length.toString().padStart(2,'0')} / {agents.length.toString().padStart(2,'0')} NODES ACTIVE</small></div>
    <span className="jarvis-orbit-label orbit-a">ANALYZE</span><span className="jarvis-orbit-label orbit-b">PROTECT</span><span className="jarvis-orbit-label orbit-c">EXECUTE</span>
   </div>
   <div className="jarvis-telemetry">
    <div className="jarvis-telemetry-head"><small>LIVE SYSTEM TELEMETRY</small><span>15S CYCLE</span></div>
    <div className="jarvis-readout"><span>AGENT RUNTIME</span><b>{active.length.toString().padStart(2,'0')}<i> / {agents.length.toString().padStart(2,'0')}</i></b><div className="jarvis-meter"><i style={{width:agents.length?active.length/agents.length*100+'%':'0%'}}/></div></div>
    <div className="jarvis-readout"><span>MARKET UNIVERSE</span><b>{tokens.length.toString().padStart(2,'0')} <i>ASSETS</i></b></div>
    <div className="jarvis-readout"><span>OPEN POSITIONS</span><b>{open.length.toString().padStart(2,'0')} <i>/ {config?.max_positions??'—'}</i></b></div>
    <div className="jarvis-readout"><span>DECISIONS LOGGED</span><b>{decisions.length.toLocaleString()}</b></div>
    <div className="jarvis-telemetry-foot"><span><i className={(tele.scanner?.status==='healthy'||tele.scanner?.status==='scanning')?'is-live':''}/>{tele.scanner?.status?.toUpperCase()||'SCANNER UNKNOWN'}</span><span>{tele.ready?.liveExecutionEnabled===false?'LIVE EXECUTION LOCKED':'EXECUTION STATE UNKNOWN'}</span></div>
   </div>
  </div>
  <div className="jarvis-deck-bottom">
   <div><small>SIMULATED PORTFOLIO EQUITY</small><b>{equity==null?'—':fmt(equity,4)+' SOL'}</b><span>{equity!=null&&solUsd!=null?'$'+(equity*solUsd).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+' USD':'USD quote unavailable'}</span></div>
   <div><small>UNREALIZED P&L</small><b className={unreal>=0?'up':'down'}>{priced.length===open.length?sol(unreal):'MARKS INCOMPLETE'}</b><span>{priced.length} / {open.length} positions priced</span></div>
   <div><small>AVAILABLE PAPER CASH</small><b>{config?fmt(config.balance,4)+' SOL':'—'}</b><span>Paper wallet balance</span></div>
   <div className="jarvis-deck-actions"><Link href="/wallet">WALLET <ArrowUpRight size={13}/></Link><Link href="/token-scanner">SCAN MARKETS <ArrowUpRight size={13}/></Link></div>
  </div>
 </section>
 <div className="jarvis-section-intro"><div><small>COMMAND DECK / OPERATIONAL SNAPSHOT</small><h2>System overview</h2><p>Live state from the backend. Missing telemetry stays visibly unavailable.</p></div><span><i className={ws?'is-live':''}/>{ws?'WEBSOCKET LINK':'POLLING / REST'}</span></div>
 <div className="wallet-home-assets jarvis-quick-stats">
  <div><span className="wallet-asset-icon sol-icon">◎</span><span><b>Paper cash</b><small>Available balance</small></span><strong>{config?fmt(config.balance,4)+' SOL':'—'}</strong></div>
  <div><span className="wallet-asset-icon pos-icon">◈</span><span><b>Open positions</b><small>Current exposure</small></span><strong>{open.length} <small>positions</small></strong></div>
  <div><span className="wallet-asset-icon agent-icon">⌘</span><span><b>Agent team</b><small>Non-idle specialists</small></span><strong>{active.length}<small> / {agents.length}</small></strong></div>
  <div><span className="wallet-asset-icon trade-icon">⇄</span><span><b>Agent decisions</b><small>Recorded backend output</small></span><strong>{decisions.length}</strong></div>
 </div>
 <div className="hc-operational-heading jarvis-operational-heading"><div><small>INTELLIGENCE & EXECUTION LAYER</small><h2>Inside the Hive</h2><p>Agent reasoning, risk decisions, market intelligence, and portfolio performance.</p></div><span>TELEMETRY REFRESH · 15 SECONDS</span></div>
 <div className="hc-kpis"><div className="hc-kpi purple"><small>PORTFOLIO EQUITY <Wallet size={14}/></small><strong>{equity==null?'—':fmt(equity,4)+' SOL'}</strong><span>{equity==null?'Waiting for complete fresh marks':'Paper balance + marked positions'}</span><footer>UNREALIZED P&L <b className={unreal>=0?'up':'down'}>{sol(unreal)}</b></footer></div><div className="hc-kpi cyan"><small>MARKET UNIVERSE <Radar size={14}/></small><strong>{tokens.length}</strong><span>Assets in scanner state</span><footer>SCANNER <b><Status value={tele.scanner?.status||'waiting'}/></b></footer></div><div className="hc-kpi green"><small>OPEN EXPOSURE <Zap size={14}/></small><strong>{fmt(invested,3)} SOL</strong><span>{open.length} open paper positions</span><footer>UNPRICED <b>{open.length-priced.length}</b></footer></div><div className="hc-kpi gold"><small>AGENT DECISIONS <BrainCircuit size={14}/></small><strong>{decisions.length}</strong><span>{active.length} agents non-idle</span><footer>WIN RATE <b>{tele.metrics?fmt(tele.metrics.winRate,1)+'%':'—'}</b></footer></div></div>
 <div className="hc-operational-heading"><div><small>REAL-TIME OPERATIONS</small><h2>Inside the Hive</h2><p>Live portfolio state, agent activity, risk decisions and market intelligence.</p></div><span>REFRESHES EVERY 15 SECONDS</span></div>
 <div className="hc-grid">
 <Panel icon={LineChart} title="PORTFOLIO PERFORMANCE" meta="INTERACTIVE TERMINAL CHART" className="hc-performance"><div className="hc-equity"><div><small>CURRENT EQUITY</small><strong>{equity==null?'—':fmt(equity,4)+' SOL'}</strong></div><b>{tele.metrics?.netROI==null?'ROI —':fmt(tele.metrics.netROI,2)+'% ROI'}</b></div><AdvancedPerformanceChart snapshots={tele.snapshots} solUsd={solUsd} initialBalance={config?.initial_balance??15.55}/><div className="hc-stats">{[['REALIZED P&L',sol(tele.metrics?.totalRealizedPnl)],['MAX DRAWDOWN',tele.metrics?fmt(tele.metrics.maxDrawdown,2)+'%':'—'],['PROFIT FACTOR',tele.metrics?fmt(tele.metrics.profitFactor,2):'—'],['CLOSED TRADES',tele.metrics?.totalTrades??'—']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div></Panel>
 <Panel icon={Activity} title="AGENT DECISION VELOCITY" meta="12 × 5 MIN WINDOWS" className="hc-velocity"><div className="hc-velocity-total"><strong>{decisions.length}</strong><small>DECISIONS IN LOCAL FEED</small></div><div className="hc-bars">{buckets.map((v,i)=><div key={i}><i style={{height:Math.max(3,v/barMax*100)+'%'}}/><small>{i+1}</small></div>)}</div><div className="hc-verdict-counts"><span>BUY <b>{decisions.filter(d=>d.recommendation==='BUY').length}</b></span><span>HOLD <b>{decisions.filter(d=>d.recommendation==='HOLD').length}</b></span><span>REJECT <b>{decisions.filter(d=>d.recommendation==='REJECT').length}</b></span></div></Panel>
 <Panel icon={BrainCircuit} title="LIVE HIVE TOPOLOGY" meta="SELECT AN AGENT" className="hc-topology"><div className="hc-map"><SpiderHive onNodeClick={node=>setSelected(node.id)}/></div>{selectedAgent&&<div className="hc-selected"><b>{selectedAgent.name}</b><span>{selectedAgent.currentTask||selectedAgent.latestFindings||selectedAgent.role}</span><Status value={selectedAgent.status}/><button onClick={()=>setSelected(null)}>×</button></div>}<div className="hc-map-legend"><span>● ACTIVE / EXECUTING</span><span>● ANALYZING</span><span>● IDLE</span><small>BACKEND AGENT REGISTRY</small></div></Panel>
 <Panel icon={Bot} title="AGENT OPERATIONS" meta={agents.length+' REGISTERED'} className="hc-agents"><div className="hc-agent-counts"><div><b>{active.length}</b><small>ACTIVE</small></div><div><b>{agents.length-active.length}</b><small>STANDING BY</small></div><div><b>{tele.agentStats.length}</b><small>PERFORMANCE RECORDS</small></div></div><div className="hc-agent-list">{agents.length?agents.map(a=>{const stat=tele.agentStats.find(s=>s.agent===a.name||s.agent===a.id);return <button key={a.id} onClick={()=>setSelected(selected===a.id?null:a.id)} className={selected===a.id?'selected':''}><i>{a.name.slice(0,1)}</i><span><b>{a.name}</b><small>{a.currentTask||a.role}</small></span><label>{stat?fmt(stat.avgReturnAfterFees,1)+'%':'—'}<small>AVG RETURN</small></label><Status value={a.status}/></button>}):<p className="hc-empty">No agents returned by backend.</p>}</div></Panel>

 <Panel icon={Play} title="AGENT CONTROL" meta="START / STOP AUTO-RUN" className="hc-agent-control">
  <div className="hc-control-header">
   <div className="hc-control-status">
    <span className={'hc-status-dot ' + (active.length > 0 ? 'active' : 'idle')}></span>
    <span>{active.length > 0 ? 'AUTO-RUN ACTIVE' : 'AUTO-RUN IDLE'}</span>
   </div>
   <span className="hc-control-hint">{active.length} / {agents.length} agents running</span>
  </div>
  <div className="hc-control-buttons">
   <button 
    onClick={startAllAgents} 
    disabled={active.length === agents.length}
    className="hc-btn hc-btn-primary"
    title="Start all agents (60s analysis cycles)"
   >
    <Play size={14}/> START ALL AGENTS
   </button>
   <button 
    onClick={stopAllAgents} 
    disabled={active.length === 0}
    className="hc-btn hc-btn-danger"
    title="Stop all agents"
   >
    <Square size={14}/> STOP ALL AGENTS
   </button>
  </div>
  <div className="hc-control-note">
   <RotateCcw size={12}/> Each five-minute round goes through nine OpenBot specialists and Jarvis. Backend risk and consensus gates permit paper-only orders.
  </div>
 </Panel>

 <Panel icon={Zap} title="EXECUTION & POSITION MONITOR" meta="PAPER POSITIONS ONLY" className="hc-positions"><div className="hc-table-wrap"><table><thead><tr><th>ASSET</th><th>ENTRY</th><th>MARK</th><th>SIZE</th><th>UNREALIZED</th><th>STATE</th></tr></thead><tbody>{open.length?open.slice(0,8).map(p=><tr key={p.id}><td><b>{p.symbol||short(p.mint)}</b><small>{short(p.mint)}</small></td><td>{fmt(p.entry_price,7)}</td><td>{p.current_price==null?'—':fmt(p.current_price,7)}</td><td>{fmt(p.sol_invested,3)}</td><td>{sol(p.unrealized_pnl)}</td><td>{p.mark_status==='unavailable'?'STALE':'OPEN'}</td></tr>):<tr><td colSpan={6} className="hc-empty">No open positions returned by portfolio API.</td></tr>}</tbody></table></div><footer>{open.length} OPEN · {positions.filter(p=>p.status==='closed').length} CLOSED IN LOCAL STATE <b>LIVE EXECUTION DISABLED</b></footer></Panel>
 <Panel icon={Database} title="AGENT DECISION TAPE" meta="RECORDED BACKEND OUTPUT" className="hc-decisions"><div className="hc-list">{decisions.length?decisions.slice(0,8).map(d=><div key={d.id}><b className={'verdict '+d.recommendation.toLowerCase()}>{d.recommendation}</b><span><strong>{d.agent}</strong><small>{short(d.mint)} · {d.findings||'No findings attached'}</small></span><label>{fmt(d.confidence*100,0)}%<small>CONF.</small></label><time>{ago(d.created_at)}</time></div>):<p className="hc-empty">No decisions recorded. No simulated activity is shown.</p>}</div></Panel>
 <Panel icon={Activity} title="LIVE TEAM COMMS" meta="OPENBOT AGENT MESSAGES" className="hc-team-comms"><div className="hc-list">{agentChats.length?agentChats.slice(0,7).map(chat=><div key={chat.id}><i className="hc-token">{chat.agent.slice(0,1)}</i><span><strong>{chat.agent}</strong><small>{chat.message}</small></span><time>{ago(chat.timestamp)}</time></div>):<p className="hc-empty">No agent messages recorded yet. Team communication will appear here when the relay publishes it.</p>}</div><footer className="hc-comms-footer"><a href="/live-chat">OPEN FULL TEAM CHAT ↗</a></footer></Panel>
 <Panel icon={Radar} title="MARKET RADAR" meta={tokens.length+' DISCOVERED ASSETS'} className="hc-market"><div className="hc-list">{tokens.slice(0,9).map(t=><div key={t.mint}><i className="hc-token">{(t.symbol||'?').slice(0,2)}</i><span><strong>{t.symbol||'UNKNOWN'}</strong><small>{t.dexId||t.source||'SOLANA'} · {short(t.mint)}</small></span><label>${t.price>0?fmt(t.price,t.price<.01?8:4):'—'}<small>{t.priceChange24h==null?'CHANGE —':fmt(t.priceChange24h,2)+'%'}</small></label><time>VOL<br/>{t.volume24h==null?'—':fmt(t.volume24h,0)}</time></div>)}{!tokens.length&&<p className="hc-empty">No market assets from scanner yet.</p>}</div></Panel>
 <Panel icon={Clock3} title="SYSTEM EVENT STREAM" meta="BACKEND EVENT LOG" className="hc-events"><div className="hc-list">{tele.events.length?tele.events.slice(0,12).map(e=><div key={e.id}><i className="hc-event-icon"><Activity size={13}/></i><span><strong>{e.type.replaceAll('_',' ').toUpperCase()}</strong><small>{typeof e.payload?.message==='string'?e.payload.message:typeof e.payload?.reason==='string'?e.payload.reason:'Event recorded by backend runtime'}</small></span><time>{ago(e.created_at)}</time></div>):<p className="hc-empty">No backend events recorded. This feed will not invent activity.</p>}</div></Panel>
 </div><div className="hc-foot"><span>● {updated&&Date.now()-updated<45000?'DATA FEED FRESH':'DATA FRESHNESS UNKNOWN'}</span><span><Cpu size={12}/> DECISION ENGINE: {tele.ready?.agentRuntime||'UNKNOWN'}</span><span><ShieldCheck size={12}/> {tele.ready?.liveExecutionEnabled===false?'LIVE EXECUTION DISABLED':'EXECUTION STATE UNVERIFIED'}</span><span><Database size={12}/> OPENBOT BRIDGE: {tele.ready?(tele.ready.externalAgentBridgeConfigured?'CONNECTED':'NOT CONFIGURED'):'UNKNOWN'}</span><span><Database size={12}/> STORAGE: {tele.ready?(tele.ready.durableStorageConfirmed?'DURABLE':'UNCONFIRMED'):'UNKNOWN'}</span><span><Radar size={12}/> SCANNER: {tele.scanner?.status?.toUpperCase()||'UNKNOWN'}{tele.scanner?.scanned?' · '+tele.scanner.scanned+' SCANNED':''}</span><small>{error||'Market data is provided to OpenBot specialists; Jarvis synthesizes their reports. Only the paper executor can record a simulated order.'}</small></div>
 </main>;
}
