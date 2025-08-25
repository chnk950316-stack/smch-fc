
import React, { useEffect, useMemo, useState } from "react";
// dnd-kit
import { DndContext, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
// Firebase
import { initializeApp } from "firebase/app";
import { getFirestore, doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";

/**
 * SMCH FC Manager – FIFA Style
 * Tabs:
 * 1) Attendance (참/불참 + 차량번호 문자 복사)
 * 2) Squad (카드형 선수, 포지션 제약, 케미, 팀 평점, 실시간 공유)
 * 3) Stats (득점/실점/메모)
 */

// ---- Firebase ----
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};
let _app: any = null; let _db: any = null; function db(){ if(!_app) _app = initializeApp(firebaseConfig); if(!_db) _db = getFirestore(_app); return _db; }

// ---- Types & Data ----
type FormationId = "4-3-3" | "4-4-2" | "4-2-3-1";

type Spot = { id: string; label: string; x: number; y: number; side: 'L'|'C'|'R'; line: 'GK'|'DEF'|'MID'|'ATT'; };

type Formation = { id: FormationId; name: string; spots: Spot[] };

type Player = {
  id: string;
  name: string;
  number?: string;
  phone?: string;
  plate?: string;
  photoUrl?: string;
  group?: string;
  positionPrimary: string;
  positionAlt?: string[];
  foot?: 'L'|'R';
  pace?: number; shot?: number; pass?: number; dribble?: number; defense?: number; physical?: number;
};

type AttendanceMap = Record<string, boolean>;
type SquadDoc = { formation: FormationId; assignment: Record<string,string|null>; bench: string[]; updatedAt?: any; updatedBy?: string };
type StatsDoc = { gf: number; ga: number; notes: string };

const formations: Record<FormationId, Formation> = {
  "4-3-3": {
    id: "4-3-3", name: "4-3-3",
    spots: [
      { id: "GK", label: "GK", x:50, y:94, side:'C', line:'GK' },
      { id: "LB", label: "LB", x:20, y:78, side:'L', line:'DEF' },
      { id: "LCB", label: "LCB", x:38, y:82, side:'L', line:'DEF' },
      { id: "RCB", label: "RCB", x:62, y:82, side:'R', line:'DEF' },
      { id: "RB", label: "RB", x:80, y:78, side:'R', line:'DEF' },
      { id: "LCM", label: "LCM", x:35, y:60, side:'L', line:'MID' },
      { id: "CM", label: "CM", x:50, y:55, side:'C', line:'MID' },
      { id: "RCM", label: "RCM", x:65, y:60, side:'R', line:'MID' },
      { id: "LW", label: "LW", x:25, y:35, side:'L', line:'ATT' },
      { id: "ST", label: "ST", x:50, y:28, side:'C', line:'ATT' },
      { id: "RW", label: "RW", x:75, y:35, side:'R', line:'ATT' },
    ],
  },
  "4-4-2": {
    id: "4-4-2", name: "4-4-2",
    spots: [
      { id: "GK", label: "GK", x:50, y:94, side:'C', line:'GK' },
      { id: "LB", label: "LB", x:20, y:78, side:'L', line:'DEF' },
      { id: "LCB", label: "LCB", x:38, y:82, side:'L', line:'DEF' },
      { id: "RCB", label: "RCB", x:62, y:82, side:'R', line:'DEF' },
      { id: "RB", label: "RB", x:80, y:78, side:'R', line:'DEF' },
      { id: "LM", label: "LM", x:25, y:60, side:'L', line:'MID' },
      { id: "LCM", label: "LCM", x:40, y:55, side:'L', line:'MID' },
      { id: "RCM", label: "RCM", x:60, y:55, side:'R', line:'MID' },
      { id: "RM", label: "RM", x:75, y:60, side:'R', line:'MID' },
      { id: "LS", label: "LS", x:42, y:30, side:'L', line:'ATT' },
      { id: "RS", label: "RS", x:58, y:30, side:'R', line:'ATT' },
    ],
  },
  "4-2-3-1": {
    id: "4-2-3-1", name: "4-2-3-1",
    spots: [
      { id: "GK", label: "GK", x:50, y:94, side:'C', line:'GK' },
      { id: "LB", label: "LB", x:20, y:78, side:'L', line:'DEF' },
      { id: "LCB", label: "LCB", x:38, y:82, side:'L', line:'DEF' },
      { id: "RCB", label: "RCB", x:62, y:82, side:'R', line:'DEF' },
      { id: "RB", label: "RB", x:80, y:78, side:'R', line:'DEF' },
      { id: "LCDM", label: "LCDM", x:42, y:63, side:'L', line:'MID' },
      { id: "RCDM", label: "RCDM", x:58, y:63, side:'R', line:'MID' },
      { id: "LAM", label: "LAM", x:35, y:48, side:'L', line:'MID' },
      { id: "CAM", label: "CAM", x:50, y:45, side:'C', line:'MID' },
      { id: "RAM", label: "RAM", x:65, y:48, side:'R', line:'MID' },
      { id: "ST", label: "ST", x:50, y:30, side:'C', line:'ATT' },
    ],
  },
};

const defaultBenchNames = ["김1","김2","김3","이1","이2","박1","박2","최1","최2","정1","정2","한1","문1","송1","윤1"];

// ---- Utilities ----
const clamp = (n:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, n));

function baseOvrForSpot(p: Player, spotId: string): number {
  const s = {
    pace: p.pace ?? 60, shot: p.shot ?? 60, pass: p.pass ?? 60, dribble: p.dribble ?? 60, defense: p.defense ?? 60, physical: p.physical ?? 60,
  };
  const id = spotId;
  if (id === 'GK') return s.defense*0.6 + s.physical*0.2 + s.pass*0.2;
  if (['LCB','RCB','CB'].includes(id)) return s.defense*0.5 + s.physical*0.3 + s.pace*0.2;
  if (['LB','RB','LM','RM','LW','RW'].includes(id)) return s.pace*0.4 + s.pass*0.3 + s.defense*0.3;
  if (['LCM','CM','RCM','LCDM','RCDM','CAM','LAM','RAM'].includes(id)) return s.pass*0.4 + s.dribble*0.3 + s.defense*0.3;
  if (['ST','LS','RS'].includes(id)) return s.shot*0.5 + s.pace*0.3 + s.dribble*0.2;
  return (s.pace+s.shot+s.pass+s.dribble+s.defense+s.physical)/6;
}

function fitPenalty(p: Player, spotId: string): number {
  const primary = p.positionPrimary;
  const alt = new Set(p.positionAlt || []);
  const spotToPos: Record<string,string[]> = {
    GK: ['GK'],
    LB: ['LB','LWB'], RB:['RB','RWB'],
    LCB:['CB'], RCB:['CB'], CB:['CB'],
    LCM:['CM','CDM','CAM'], CM:['CM','CDM','CAM'], RCM:['CM','CDM','CAM'],
    LM:['LM','LW'], RM:['RM','RW'],
    LW:['LW','LM','ST'], RW:['RW','RM','ST'],
    LS:['ST','CF'], RS:['ST','CF'], ST:['ST','CF'],
    LCDM:['CDM','CM'], RCDM:['CDM','CM'],
    LAM:['CAM','LM'], CAM:['CAM','CM'], RAM:['CAM','RM'],
  };
  const allows = spotToPos[spotId] || [];
  if (allows.includes(primary)) return 0;
  for (const a of alt) if (allows.includes(a)) return 2;
  return 4;
}

function chemBonus(p: Player, spot: Spot, lineGroups: Record<'DEF'|'MID'|'ATT', Record<string, number>>): number {
  let bonus = 0;
  if (spot.side === 'L' && p.foot === 'L') bonus += 1;
  if (spot.side === 'R' && p.foot === 'R') bonus += 1;
  const g = p.group || '';
  if (g && lineGroups[spot.line][g] && lineGroups[spot.line][g] >= 2) bonus += 1;
  return bonus;
}

function Tabs({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: { id: string; label: string }[] }) {
  return (
    <div className="flex gap-2">
      {items.map((it) => (
        <button key={it.id} onClick={() => onChange(it.id)} className={`px-3 py-2 rounded-lg text-sm border ${value === it.id ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white border-gray-300'}`}>{it.label}</button>
      ))}
    </div>
  );
}

// ---- Attendance Page ----
function AttendancePage(){
  const [roomId, setRoomId] = useState('default-match');
  const [players, setPlayers] = useState<Player[]>([]);
  const [attend, setAttend] = useState<AttendanceMap>({});
  const [fieldMgrPhone, setFieldMgrPhone] = useState('');

  useEffect(()=>{
    const ref = doc(db(), 'meta', 'players');
    return onSnapshot(ref, snap => {
      const data = snap.data() as any;
      const list: Player[] = (data?.list || []).map((p:any, i:number) => ({ id: p.id || String(i), ...p }));
      if(!list.length){
        // fallback demo players
        const temp = defaultBenchNames.map((n,i)=>({ id: String(i), name: n, positionPrimary: 'CM', positionAlt: ['LM','RM'], foot: i%2? 'L':'R', pace:65, shot:60, pass:60, dribble:60, defense:60, physical:60 } as Player));
        setPlayers(temp);
      } else setPlayers(list);
    });
  },[]);

  useEffect(()=>{
    const ref = doc(db(), 'attendance', roomId);
    return onSnapshot(ref, snap => {
      const data = snap.data() as any;
      setAttend(data?.map || {});
      setFieldMgrPhone(data?.fieldMgrPhone || '');
    });
  },[roomId]);

  async function toggleAttend(pid: string, yes: boolean){
    const ref = doc(db(), 'attendance', roomId);
    const next = { ...attend, [pid]: yes };
    await setDoc(ref, { map: next, updatedAt: serverTimestamp() }, { merge: true });
  }

  const presentPlayers = players.filter(p => attend[p.id]);
  const plateLine = presentPlayers.map(p=>p.plate).filter(Boolean).join(', ');
  const smsText = `안녕하세요. ${roomId} 차량번호 명단입니다:\n${plateLine || '(없음)'}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="경기/방 ID" value={roomId} onChange={e=>setRoomId(e.target.value)} />
        <input className="rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="구장담당자 휴대폰" value={fieldMgrPhone} onChange={async (e)=>{ setFieldMgrPhone(e.target.value); await setDoc(doc(db(),'attendance',roomId), { fieldMgrPhone: e.target.value }, { merge: true }); }} />
        <button className="px-3 py-2 rounded-lg text-sm bg-white border border-gray-300" onClick={()=>{ navigator.clipboard.writeText(smsText); alert('차량번호 문자가 복사되었습니다.'); }}>단장: 차량번호 문자 만들기(복사)</button>
      </div>

      <div className="rounded-2xl bg-white shadow border border-gray-200 p-3">
        <div className="flex items-center justify-between mb-2"><h2 className="font-semibold">출석 ({presentPlayers.length}/{players.length})</h2></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {players.map(p => (
            <div key={p.id} className="flex items-center justify-between gap-2 border rounded-lg p-2 bg-gray-50">
              <div>
                <div className="font-semibold text-sm">{p.name} <span className="text-gray-500">#{p.number || '-'}</span></div>
                <div className="text-xs text-gray-500">{p.phone || '-'} · {p.plate || '-'}</div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={()=>toggleAttend(p.id,true)} className={`px-2 py-1 rounded text-xs border ${attend[p.id] ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white border-gray-300'}`}>참</button>
                <button onClick={()=>toggleAttend(p.id,false)} className={`px-2 py-1 rounded text-xs border ${attend[p.id]===false ? 'bg-rose-600 text-white border-rose-700' : 'bg-white border-gray-300'}`}>불참</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-white border border-gray-200 p-3">
        <div className="text-sm text-gray-700 mb-1">미리보기</div>
        <pre className="text-xs bg-gray-100 p-2 rounded overflow-x-auto whitespace-pre-wrap">{smsText}</pre>
      </div>
    </div>
  );
}

// ---- Squad Page (FIFA style) ----
function PlayerCard({ p, rating }: { p: Player; rating: number }){
  return (
    <div className="w-28 h-40 rounded-xl shadow bg-white border border-gray-200 overflow-hidden relative">
      <div className="absolute right-1 top-1 text-[10px] px-1 py-0.5 rounded bg-gray-900 text-white">{p.positionPrimary}</div>
      <div className="absolute left-1 top-1 text-xs font-extrabold">{clamp(Math.round(rating),0,99)}</div>
      <div className="h-16 w-full bg-gradient-to-b from-yellow-200 to-yellow-100 flex items-center justify-center">
        {p.photoUrl ? (<img src={p.photoUrl} alt={p.name} className="w-14 h-14 object-cover rounded-full border-2 border-white" />) : (
          <div className="w-14 h-14 rounded-full bg-gray-200 border-2 border-white flex items-center justify-center text-xs">No Photo</div>
        )}
      </div>
      <div className="p-2">
        <div className="text-sm font-bold truncate">{p.name} <span className="text-gray-500">#{p.number || '-'}</span></div>
        <div className="text-[10px] text-gray-500 truncate">{p.group || '—'} · {p.foot || '-'}</div>
        <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
          <div>PAC {p.pace ?? 60}</div>
          <div>SHO {p.shot ?? 60}</div>
          <div>PAS {p.pass ?? 60}</div>
          <div>DRI {p.dribble ?? 60}</div>
          <div>DEF {p.defense ?? 60}</div>
          <div>PHY {p.physical ?? 60}</div>
        </div>
      </div>
    </div>
  );
}

function BenchChip({ id, name, onRemove }: { id: string; name: string; onRemove?: ()=>void }){
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id, data: { name } });
  const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="select-none inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium shadow-sm bg-white border border-gray-200 active:scale-[0.98]">
      <span className="truncate max-w-[8rem]">{name}</span>
      {onRemove && (<button onClick={onRemove} className="text-xs px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200">-</button>)}
    </div>
  )
}

function SquadPage(){
  const [roomId, setRoomId] = useState('default-match');
  const [live, setLive] = useState(false);
  const [isCaptain, setIsCaptain] = useState(false);

  const [formationId, setFormationId] = useState<FormationId>('4-3-3');
  const formation = formations[formationId];

  const [players, setPlayers] = useState<Player[]>([]);
  useEffect(()=>{
    const ref = doc(db(),'meta','players');
    return onSnapshot(ref, snap=>{
      const data = snap.data() as any;
      const list: Player[] = (data?.list || []).map((p:any,i:number)=>({ id: p.id || String(i), ...p }));
      if (!list.length) {
        const temp = defaultBenchNames.map((n,i)=>({ id: String(i), name: n, positionPrimary: 'CM', positionAlt: ['LM','RM'], foot: i%2? 'L':'R', pace:65, shot:60, pass:60, dribble:60, defense:60, physical:60 } as Player));
        setPlayers(temp);
      } else setPlayers(list);
    });
  },[]);

  const playerById = useMemo(()=>Object.fromEntries(players.map(p=>[p.id,p])),[players]);

  const [assignment, setAssignment] = useState<Record<string,string|null>>(()=>Object.fromEntries(formation.spots.map(s=>[s.id,null])));
  const [bench, setBench] = useState<string[]>(()=>players.map(p=>p.id));

  useEffect(()=>{
    setAssignment(prev=>{
      const next = Object.fromEntries(formation.spots.map(s=>[s.id, prev[s.id] ?? null]));
      return next as Record<string,string|null>;
    })
  },[formationId]);

  useEffect(()=>{
    if(!live) return;
    const ref = doc(db(),'squads',roomId);
    return onSnapshot(ref, snap=>{
      const data = snap.data() as SquadDoc | undefined; if(!data) return;
      setFormationId(data.formation);
      setAssignment(data.assignment);
      setBench(data.bench);
    });
  },[live, roomId]);

  function pushSquad(nextAssign: Record<string,string|null>, nextBench: string[]){
    if(!live || !isCaptain) return;
    const ref = doc(db(),'squads',roomId);
    const payload: SquadDoc = { formation: formationId, assignment: nextAssign, bench: nextBench, updatedAt: serverTimestamp(), updatedBy: 'captain' };
    setDoc(ref, payload, { merge: true });
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 100, tolerance: 6 } })
  );

  function onDrop(name: string, overId: string){
    setAssignment(prev=>{
      const curSpot = Object.entries(prev).find(([_,pid])=>pid===name)?.[0];
      const next = { ...prev } as Record<string,string|null>;
      if(overId==='BENCH'){
        if(curSpot) next[curSpot]=null;
        setBench(b=>{ const nb = Array.from(new Set([...b,name])); pushSquad(next, nb); return nb; });
        return next;
      }
      const someone = next[overId];
      if(curSpot) next[curSpot]=null; else setBench(b=>b.filter(id=>id!==name));
      next[overId]=name;
      if(someone){ if(curSpot) next[curSpot]=someone; else setBench(b=>Array.from(new Set([...b, someone]))); }
      setBench(b=>{ const nb = b.filter(id=>id!==name); pushSquad(next, nb); return nb; });
      return next;
    })
  }

  const lineGroups = useMemo(()=>{
    const g: Record<'DEF'|'MID'|'ATT', Record<string,number>> = { DEF:{}, MID:{}, ATT:{} };
    for (const s of formation.spots){ if(!assignment[s.id]) continue; const p = playerById[assignment[s.id] as string]; if(!p) continue; if(s.line==='GK') continue; const key = p.group || ''; if(!key) continue; g[s.line][key] = (g[s.line][key]||0)+1; }
    return g;
  },[assignment, formation, playerById]);

  const perSpotRating: Record<string, number> = useMemo(()=>{
    const map: Record<string,number> = {};
    for (const s of formation.spots){
      const pid = assignment[s.id]; if(!pid){ map[s.id]=0; continue; }
      const p = playerById[pid]; if(!p){ map[s.id]=0; continue; }
      const base = baseOvrForSpot(p, s.id);
      const penalty = fitPenalty(p, s.id);
      const chem = chemBonus(p, s, lineGroups);
      map[s.id] = clamp(Math.round(base + chem - penalty), 0, 99);
    }
    return map;
  }, [assignment, formation, playerById, lineGroups]);

  const teamRating = useMemo(()=>{
    const vals = formation.spots.map(s=>perSpotRating[s.id]).filter(v=>v>0);
    if(!vals.length) return 0;
    return Math.round(vals.reduce((a,b)=>a+b,0)/vals.length);
  },[perSpotRating, formation]);

  function SpotCircle({ spot }: { spot: Spot }){
    const pid = assignment[spot.id]; const p = pid ? playerById[pid] : undefined; const rating = perSpotRating[spot.id] || 0;
    return (
      <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
        <div className={`w-18 h-18 p-1 rounded-full flex items-center justify-center`}> 
          {p ? (
            <div className="relative">
              <PlayerCard p={p} rating={rating} />
              <div className="absolute -bottom-5 left-0 right-0 text-center text-[10px] text-white/90">{spot.label}</div>
            </div>
          ) : (
            <div className={`w-16 h-16 rounded-full border-2 border-white/70 bg-white/80 shadow flex items-center justify-center text-xs text-gray-700`}>{spot.label}</div>
          )}
        </div>
      </div>
    );
  }

  function SortChip({ id }: { id: string }){
    const p = playerById[id];
    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id, data: { name: id } });
    const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition };
    return (
      <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="active:scale-[0.98]">
        <div className="flex items-center gap-2 border rounded-lg p-2 bg-white shadow-sm">
          <div className="w-8 h-8 rounded bg-gray-200 flex items-center justify-center text-[10px]">{p?.number || '-'}</div>
          <div className="text-sm font-medium truncate max-w-[8rem]">{p?.name || id}</div>
          <div className="ml-auto text-[10px] text-gray-500">{p?.positionPrimary || '—'} · {p?.foot || '-'}</div>
        </div>
      </div>
    );
  }

  function handleBenchDrop(nameId: string){ onDrop(nameId, 'BENCH'); }

  const STORAGE_KEY = 'smch-fifa-slots';
  const [slot, setSlot] = useState(1);
  function saveSlot(){ const payload = { formationId, assignment, bench }; localStorage.setItem(`${STORAGE_KEY}-${slot}`, JSON.stringify(payload)); alert(`슬롯 ${slot} 저장됨`); }
  function loadSlot(){ const raw = localStorage.getItem(`${STORAGE_KEY}-${slot}`); if(!raw) return; try{ const o = JSON.parse(raw); setFormationId(o.formationId); setAssignment(o.assignment); setBench(o.bench); }catch(e){} }
  function clearSlot(){ localStorage.removeItem(`${STORAGE_KEY}-${slot}`); alert(`슬롯 ${slot} 초기화`); }

  return (
    <DndContext sensors={sensors} onDragEnd={(e)=>{ const id = e.active?.data?.current?.name as string; const overId = (e.over?.id as string) || ''; if(id && overId) onDrop(id, overId); }}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="w-36 rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="경기/방 ID" value={roomId} onChange={e=>setRoomId(e.target.value)} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={isCaptain} onChange={e=>setIsCaptain(e.target.checked)} /> 단장편집</label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={live} onChange={e=>setLive(e.target.checked)} /> 라이브공유</label>
        <select className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" value={formationId} onChange={e=>setFormationId(e.target.value as FormationId)}>
          <option value="4-3-3">4-3-3</option>
          <option value="4-4-2">4-4-2</option>
          <option value="4-2-3-1">4-2-3-1</option>
        </select>
        <div className="ml-auto flex items-center gap-1">
          {[1,2,3,4].map(n=> (
            <button key={n} onClick={()=>setSlot(n)} className={`px-3 py-2 rounded-lg text-sm border ${slot===n?'bg-emerald-600 text-white border-emerald-700':'bg-white border-gray-300'}`}>{n}</button>
          ))}
          <button onClick={saveSlot} className="px-3 py-2 rounded-lg text-sm bg-emerald-600 text-white">저장</button>
          <button onClick={loadSlot} className="px-3 py-2 rounded-lg text-sm bg-white border border-gray-300">불러오기</button>
          <button onClick={clearSlot} className="px-3 py-2 rounded-lg text-sm bg-white border border-red-300 text-red-600">초기화</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2">
          <div className="relative w-full aspect-[2/3] rounded-2xl overflow-hidden shadow">
            <div className="absolute inset-0 bg-gradient-to-b from-emerald-700 to-emerald-800" />
            <div className="absolute inset-3 border-2 border-white/70 rounded-xl" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full border-2 border-white/70" />
            <div className="absolute left-1/2 -translate-x-1/2 top-[6%] w-28 h-16 border-2 border-white/70" />
            <div className="absolute left-1/2 -translate-x-1/2 bottom-[6%] w-28 h-16 border-2 border-white/70" />
            {formation.spots.map(s => (
              <div key={s.id} id={s.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                <SpotCircle spot={s} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="rounded-xl bg-white border border-gray-200 px-3 py-2 text-sm font-semibold">팀 평점: {teamRating}</div>
            <div className="text-xs text-gray-600">(주포지션 0 / 보조 -2 / 비적합 -4, 주발-사이드 +1, 같은 라인 그룹 +1)</div>
          </div>
        </div>

        <div className="lg:col-span-1">
          <div className="rounded-2xl bg-white shadow border border-gray-200 p-3">
            <div className="flex items-center justify-between mb-2"><h2 className="font-semibold">벤치 ({bench.length})</h2>
              <button className="text-xs px-2 py-1 rounded bg-gray-100 hover:bg-gray-200" onClick={()=>setBench(b=>Array.from(new Set(b)).sort())}>정렬/중복제거</button>
            </div>
            <SortableContext items={bench} strategy={verticalListSortingStrategy}>
              <div className="flex flex-wrap gap-2">
                {bench.map(id => (<div key={id} onDoubleClick={()=>handleBenchDrop(id)}><SortChip id={id} /></div>))}
              </div>
            </SortableContext>
            <p className="text-[11px] text-gray-500 mt-2">벤치에서 포지션으로 드래그 / 더블클릭 → 벤치로</p>
          </div>
        </div>
      </div>
    </DndContext>
  );
}

// ---- Stats Page ----
function StatsPage(){
  const [roomId, setRoomId] = useState('default-match');
  const [gf, setGf] = useState(0); const [ga, setGa] = useState(0); const [notes, setNotes] = useState('');
  useEffect(()=>{ const ref = doc(db(),'stats',roomId); return onSnapshot(ref, snap=>{ const d = snap.data() as StatsDoc | undefined; if(!d) return; setGf(d.gf||0); setGa(d.ga||0); setNotes(d.notes||''); }); },[roomId]);
  async function save(){ await setDoc(doc(db(),'stats',roomId), { gf, ga, notes, updatedAt: serverTimestamp() }, { merge: true }); alert('저장되었습니다.'); }
  const result = gf>ga? '승' : (gf===ga? '무' : '패');
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input className="rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="경기/방 ID" value={roomId} onChange={e=>setRoomId(e.target.value)} />
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">결과: <b>{result}</b></div>
      </div>
      <div className="grid grid-cols-2 gap-2 max-w-sm">
        <label className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2"><span className="text-sm">득점(GF)</span>
          <input type="number" className="flex-1 text-right outline-none" value={gf} onChange={e=>setGf(parseInt(e.target.value||'0'))} />
        </label>
        <label className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2"><span className="text-sm">실점(GA)</span>
          <input type="number" className="flex-1 text-right outline-none" value={ga} onChange={e=>setGa(parseInt(e.target.value||'0'))} />
        </label>
      </div>
      <textarea className="w-full min-h-[120px] rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="메모 (골/도움/카드 등)" value={notes} onChange={e=>setNotes(e.target.value)} />
      <button className="px-3 py-2 rounded-lg text-sm bg-emerald-600 text-white" onClick={save}>저장</button>
    </div>
  );
}

export default function App(){
  const [tab, setTab] = useState('attendance');
  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-emerald-50 to-emerald-100 p-3 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-extrabold tracking-tight">⚽ SMCH FC Manager – FIFA Style</h1>
          <Tabs value={tab} onChange={setTab} items={[{id:'attendance',label:'1) 출석/차량'},{id:'squad',label:'2) 스쿼드'},{id:'stats',label:'3) 경기결과'}]} />
        </div>
        {tab==='attendance' && <AttendancePage/>}
        {tab==='squad' && <SquadPage/>}
        {tab==='stats' && <StatsPage/>}
      </div>
    </div>
  );
}
