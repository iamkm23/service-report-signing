'use client';
import { useEffect, useState, useRef } from 'react';
import { useParams } from 'next/navigation';

const API = '';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: '#fff', borderRadius: 14, padding: 18, boxShadow: '0 2px 12px rgba(16,30,60,.07)', border: '1px solid #e6ebf2' }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.07em', color: '#0a2a7a', marginBottom: 12 }}>{title}</div>
      {children}
    </div>
  );
}
function KV({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: '#6b7a90', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 15.5, fontWeight: 600, color: '#111a2b', marginTop: 4, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{value || '—'}</div>
    </div>
  );
}

export default function SignPage() {
  const params = useParams();
  const token = params.token as string;
  const [report, setReport] = useState<any>(null);
  const [err, setErr] = useState('');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [result, setResult] = useState('');
  const [email, setEmail] = useState('');
  const [emailResult, setEmailResult] = useState('');
  const [companyName, setCompanyName] = useState('Your Company');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasInk = useRef(false);

  const [errCode, setErrCode] = useState<number|null>(null);
  const load = async () => {
    const r = await fetch(`${API}/api/sign/${token}`);
    const j = await r.json();
    if (!r.ok) { setErrCode(r.status); setErr(j.error||'Link not valid'); }
    else {
      setReport(j.report);
      setSignerName(j.report.clientRepName || j.report.companyName || j.report.clientName || '');
      setSignerTitle(j.report.clientRepTitle || '');
    }
  };
  useEffect(()=>{ load(); fetch(`${API}/api/company`).then(r=>r.json()).then(j=>{ if(j.companyName) setCompanyName(j.companyName); }).catch(()=>{}); }, [token]);

  useEffect(()=>{
    const canvas = canvasRef.current; if(!canvas || report?.status!=='pending') return;
    const ctx = canvas.getContext('2d')!; ctx.lineWidth=3; ctx.lineCap='round'; ctx.strokeStyle='#111a2b';
    // crisp for retina
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = 190 * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineWidth=3;
    let drawing=false, last:{x:number,y:number}|null=null;
    const pos = (e:any) => {
      const r=canvas.getBoundingClientRect();
      const p=e.touches?e.touches[0]:e;
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    };
    const start=(e:any)=>{ drawing=true; last=pos(e); e.preventDefault(); };
    const move=(e:any)=>{ if(!drawing||!last) return; const p=pos(e); ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke(); last=p; hasInk.current=true; e.preventDefault(); };
    const end=()=>{ drawing=false; };
    canvas.addEventListener('mousedown', start); canvas.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, {passive:false}); canvas.addEventListener('touchmove', move, {passive:false}); canvas.addEventListener('touchend', end);
    return ()=>{ canvas.removeEventListener('mousedown', start); canvas.removeEventListener('mousemove', move); window.removeEventListener('mouseup', end); };
  }, [report]);

  const clear = () => {
    const c=canvasRef.current; if(!c) return;
    const ctx=c.getContext('2d')!; const r=c.getBoundingClientRect();
    ctx.clearRect(0,0, r.width*(window.devicePixelRatio||1), 190*(window.devicePixelRatio||1));
    hasInk.current=false;
  };
  const sign = async (e:React.FormEvent) => {
    e.preventDefault();
    if(!hasInk.current) { setResult('Please draw your signature first.'); return; }
    if(!agree) { setResult('Please confirm the checkbox.'); return; }
    const canvas = canvasRef.current!;
    const res = await fetch(`${API}/api/sign/${token}`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ signerName, signerTitle, signerEmail, signaturePng: canvas.toDataURL('image/png') }) });
    const j = await res.json();
    if(!res.ok) setResult(j.error||'Signing failed'); else location.reload();
  };
  const sendEmail = async () => {
    if(!email) { setEmailResult('Type your email first.'); return; }
    const res = await fetch(`${API}/api/sign/${token}/email-copy`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email }) });
    const j = await res.json();
    setEmailResult(j.sent ? `Copy sent to ${email}.` : (j.reason||j.error||'Could not send.'));
  };

  if (err) {
    const isExpired = errCode === 410 || /expired/i.test(err);
    return <div style={{minHeight:'100vh', background:'#f6f8fb', display:'grid', placeItems:'center', padding:20}}><div style={{background:'#fff', borderRadius:14, padding:24, maxWidth:480, width:'100%', textAlign:'center', border:'1px solid #e6ebf2'}}><div style={{fontSize:22, fontWeight:800}}>{isExpired ? 'This signing link has expired' : 'Link not valid'}</div><p style={{color:'#6b7a90', marginTop:8}}>{err}</p></div></div>;
  }
  if (!report) return <div style={{minHeight:'100vh', background:'#f6f8fb', display:'grid', placeItems:'center'}}><p style={{color:'#6b7a90'}}>Loading report…</p></div>;

  const expired = report.status==='pending' && new Date(report.expiresAt) < new Date();
  const dearName = report.clientRepName || report.companyName || report.clientName || '';
  const isSigned = report.status==='signed';
  const isCancelled = report.status==='cancelled';
  const looksSigned = isSigned || isCancelled; // cancelled reports keep the recorded signature/date

  if (expired) {
    return (
      <div style={{minHeight:'100vh', background:'#f6f8fb', padding:'18px'}}>
        <div style={{maxWidth:720, margin:'0 auto'}}>
          <div style={{background:'#fff3cd', border:'1px solid #ffe69c', borderRadius:14, padding:18, textAlign:'center'}}>
            <div style={{fontSize:18, fontWeight:800, color:'#664d03'}}>This signing link has expired</div>
            <p style={{color:'#664d03', marginTop:6, fontSize:14}}>Please ask for a new link. Report {report.reportNo} is no longer reachable via this URL.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{minHeight:'100vh', background:'#f6f8fb', padding:'14px 12px 40px'}}>
      <div style={{maxWidth:720, margin:'0 auto'}}>
        {/* top brand + status */}
        <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, marginBottom:12}}>
          <div style={{display:'flex', alignItems:'center', gap:10}}>
            <div style={{background:'#0a2a7a', color:'#fff', fontWeight:900, fontSize:16, width:36, height:36, display:'grid', placeItems:'center', borderRadius:999, letterSpacing:'.04em'}}>{(companyName || 'S').trim()[0]?.toUpperCase() || 'S'}</div>
            <div style={{lineHeight:1.1}}>
              <div style={{fontWeight:800, fontSize:13, color:'#0a2a7a'}}>{companyName}</div>
              <div style={{fontSize:11, color:'#6b7a90'}}>Service Report • {report.reportNo}</div>
            </div>
          </div>
          <span style={{fontSize:11, fontWeight:800, letterSpacing:'.06em', padding:'6px 10px', borderRadius:999, background: isCancelled ? '#fde8ea' : isSigned ? '#e6f6ec' : '#fff3cd', color: isCancelled ? '#b42318' : isSigned ? '#0a7a3a' : '#8a6d00', border:'1px solid '+(isCancelled ? '#f5b5bc' : isSigned ? '#b7e6c8' : '#ffe69c')}}>
            {isCancelled ? '✕ CANCELLED' : isSigned ? '● SIGNED & LOCKED' : '○ WAITING FOR SIGNATURE'}
          </span>
        </div>

        {isCancelled && (
          <div style={{background:'#fef3f2', border:'2px solid #f04438', borderRadius:14, padding:16, marginBottom:14}}>
            <div style={{fontWeight:800, fontSize:16, color:'#b42318'}}>This report has been cancelled by the company</div>
            <p style={{margin:'6px 0 0', color:'#7a271a', fontSize:13.5, lineHeight:1.5}}>Report {report.reportNo} is no longer valid{report.cancelledAt ? ` (cancelled on ${new Date(report.cancelledAt).toLocaleString('en-GB', { timeZone:'Asia/Singapore' })} Singapore time)` : ''}. Please contact us if you have any questions.</p>
          </div>
        )}

        {!isCancelled && (
        <div style={{background: isSigned ? '#e6f6ec' : '#fff', border:'1px solid '+(isSigned ? '#b7e6c8':'#e6ebf2'), borderRadius:14, padding:16, marginBottom:14}}>
          {isSigned ? (
            <><div style={{fontWeight:800, fontSize:16, color:'#0a7a3a'}}>Thank you — signed & locked</div>
            <p style={{margin:'6px 0 0', color:'#345', fontSize:13.5, lineHeight:1.5}}>Signed by <b>{report.signerName}</b>{report.signerTitle ? ` · ${report.signerTitle}` : ''} on {new Date(report.signedAt).toLocaleString('en-GB', { timeZone:'Asia/Singapore'})} (Singapore time). This report can no longer be changed.</p></>
          ) : (
            <><div style={{fontWeight:800, fontSize:16, color:'#111a2b'}}>Review & sign</div>
            {dearName && <p style={{margin:'6px 0 0', color:'#334', fontSize:13.5}}>Dear <b>{dearName}</b>, please review the details below and sign at the bottom. The link works until {new Date(report.expiresAt).toLocaleDateString('en-GB')}.</p>}
            {!dearName && <p style={{margin:'6px 0 0', color:'#6b7a90', fontSize:13.5}}>Please review the details below and sign at the bottom.</p>}</>
          )}
        </div>
        )}

        {/* readable report */}
        <div style={{display:'grid', gap:12}}>
          <Section title="Report details">
            <div style={{display:'grid', gap:16}}>
              <KV label="Company name" value={report.companyName || report.clientName || ''} />
              <KV label="Location" value={report.location || report.site || ''} />
            </div>
          </Section>

          <Section title="Time & purpose">
            <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:'16px 18px'}}>
              <KV label="Arrival time" value={report.arrivalTime || '—'} />
              <KV label="Departure time" value={report.departureTime || '—'} />
              <KV label="Travelling hour" value={report.travellingHour || '—'} />
              <KV label="Total hour" value={report.totalHour || '—'} />
              <KV label="Day / date" value={report.dayDate || '—'} />
              <KV label="Purpose" value={report.purpose || '—'} />
            </div>
            <div style={{marginTop:12, display:'flex', gap:12, flexWrap:'wrap'}}>
              <span style={{fontSize:12, color:'#6b7a90'}}>Company: <b style={{color:'#111a2b'}}>{report.sgeRepName || report.resRepName || '—'}</b> · {report.sgeRepTitle || report.resRepTitle || 'LEW'}</span>
              <span style={{fontSize:12, color:'#6b7a90'}}>Client: <b style={{color:'#111a2b'}}>{report.clientRepName || '—'}</b> · {report.clientRepTitle || '—'}</span>
            </div>
          </Section>

          <Section title="Initial condition / problem">
            <div style={{fontSize:15, lineHeight:1.65, color:'#1a2438', whiteSpace:'pre-wrap', wordBreak:'break-word'}}>{report.initialCondition || '—'}</div>
          </Section>

          <Section title="Description of work">
            <div style={{fontSize:15, lineHeight:1.65, color:'#1a2438', whiteSpace:'pre-wrap', wordBreak:'break-word'}}>{report.descriptionOfWork || report.workDone || '—'}</div>
          </Section>

          <Section title="Recommendation / remarks">
            <div style={{fontSize:15, lineHeight:1.65, color:'#1a2438', whiteSpace:'pre-wrap', wordBreak:'break-word'}}>{report.recommendation || report.remarks || '—'}</div>
          </Section>

          <Section title="Signatures">
            <div style={{display:'grid', gap:12}}>
              <div style={{display:'flex', gap:12, alignItems:'center', background:'#f6f8fb', border:'1px solid #e6ebf2', borderRadius:10, padding:12}}>
                <div style={{width:36, height:36, borderRadius:999, background:'#0a2a7a', color:'#fff', display:'grid', placeItems:'center', fontWeight:800, fontSize:12}}>{(companyName || 'C').trim()[0]?.toUpperCase() || 'C'}</div>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700, fontSize:14, color:'#111a2b'}}>{report.sgeRepName || report.resRepName || '—'} <span style={{fontWeight:400, color:'#6b7a90', fontSize:12}}>· {report.sgeRepTitle || report.resRepTitle || 'LEW'}</span></div>
                  <div style={{fontSize:12, color:'#6b7a90'}}>{report.sgeRepDate || report.resRepDate || report.dayDate || ''} · Company Representative</div>
                </div>
                <div style={{fontSize:11, color:'#0a7a3a', fontWeight:700, background:'#e6f6ec', border:'1px solid #b7e6c8', padding:'4px 8px', borderRadius:999}}>On record</div>
              </div>
              <div style={{display:'flex', gap:12, alignItems:'center', background: isCancelled ? '#fef3f2' : looksSigned ? '#e6f6ec' : '#fff', border:'1px solid '+(isCancelled ? '#f5b5bc' : looksSigned ? '#b7e6c8' : '#e6ebf2'), borderRadius:10, padding:12}}>
                <div style={{width:36, height:36, borderRadius:999, background: isCancelled ? '#b42318' : looksSigned ? '#0a7a3a' : '#6b7a90', color:'#fff', display:'grid', placeItems:'center', fontWeight:800, fontSize:12}}>{looksSigned ? '✓' : '○'}</div>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700, fontSize:14, color:'#111a2b'}}>{looksSigned ? report.signerName : (report.clientRepName ? `${report.clientRepName} (to sign)` : 'Customer — awaiting signature')} <span style={{fontWeight:400, color:'#6b7a90', fontSize:12}}>{looksSigned && report.signerTitle ? `· ${report.signerTitle}` : report.clientRepTitle ? `· ${report.clientRepTitle}` : ''}</span></div>
                  <div style={{fontSize:12, color:'#6b7a90'}}>{looksSigned && report.signedAt ? new Date(report.signedAt).toLocaleDateString('en-GB') + ' · Customer Representative' : 'Will sign below'}</div>
                </div>
                <div style={{fontSize:11, fontWeight:700, padding:'4px 8px', borderRadius:999, background: isCancelled ? '#b42318' : looksSigned ? '#0a7a3a' : '#ffe9a8', color: looksSigned ? '#fff' : '#664d03', border:'1px solid '+(isCancelled ? '#b42318' : looksSigned ? '#0a7a3a' : '#ffe69c')}}>{isCancelled ? 'Cancelled' : looksSigned ? 'Signed' : 'Pending'}</div>
              </div>
              {looksSigned && <p style={{margin:0, fontSize:11.5, color:'#6b7a90'}}>Signed remotely by {report.signerName} through a one-time link.{isCancelled ? ' This report has since been cancelled by the company.' : ''}</p>}
            </div>
          </Section>
        </div>

        {looksSigned ? (isSigned ? (
          <div style={{marginTop:14, display:'grid', gap:12}}>
            <a href={`${API}/api/sign/${token}/pdf`} style={{display:'block', textAlign:'center', background:'#0a2a7a', color:'#fff', padding:'15px 16px', borderRadius:12, fontWeight:800, textDecoration:'none', fontSize:15}}>Download signed PDF</a>
            <div style={{background:'#fff', border:'1px solid #e6ebf2', borderRadius:12, padding:14}}>
              <div style={{fontWeight:700, fontSize:13, marginBottom:8}}>Email me a copy</div>
              <div style={{display:'flex', gap:8}}>
                <input value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" style={{flex:1, padding:'12px 12px', borderRadius:10, border:'1px solid #d7deea', fontSize:14}} />
                <button onClick={sendEmail} style={{background:'#0a2a7a', color:'#fff', border:0, borderRadius:10, padding:'12px 16px', fontWeight:700, whiteSpace:'nowrap'}}>Send copy</button>
              </div>
              {emailResult && <div style={{marginTop:8, fontSize:13, color: emailResult.toLowerCase().includes('sent') ? '#0a7a3a' : '#b42318'}}>{emailResult}</div>}
              <p style={{margin:'10px 0 0', fontSize:12, color:'#6b7a90'}}>The PDF is the formal record — this page is the readable signing view.</p>
            </div>
          </div>
        ) : (
          <div style={{marginTop:14, background:'#fef3f2', border:'1px solid #f5b5bc', borderRadius:12, padding:14, fontSize:13.5, color:'#7a271a', textAlign:'center'}}>
            This report has been cancelled. No further action is needed — please contact us if you have any questions.
          </div>
        )) : (
          <form onSubmit={sign} style={{marginTop:14, background:'#fff', border:'1px solid #e6ebf2', borderRadius:14, padding:16, boxShadow:'0 2px 12px rgba(16,30,60,.06)'}}>
            <div style={{fontWeight:800, fontSize:15, color:'#111a2b', marginBottom:4}}>Your signature</div>
            <p style={{margin:0, fontSize:13, color:'#6b7a90', lineHeight:1.5}}>Draw inside the box. Use a finger on phone or mouse on desktop.</p>
            <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginTop:12}}>
              <div><label style={{fontSize:11, fontWeight:700, letterSpacing:'.06em', color:'#6b7a90', textTransform:'uppercase'}}>Your full name <span className="req" style={{color:'#d92d20'}}>*</span></label><input value={signerName} onChange={e=>setSignerName(e.target.value)} required placeholder="Myo" style={{width:'100%', padding:'12px 12px', borderRadius:10, border:'1px solid #d7deea', fontSize:15, marginTop:6}} /></div>
              <div><label style={{fontSize:11, fontWeight:700, letterSpacing:'.06em', color:'#6b7a90', textTransform:'uppercase'}}>Title</label><input value={signerTitle} onChange={e=>setSignerTitle(e.target.value)} placeholder="PM / Manager" style={{width:'100%', padding:'12px 12px', borderRadius:10, border:'1px solid #d7deea', fontSize:15, marginTop:6}} /></div>
            </div>
            <div style={{marginTop:12}}><label style={{fontSize:11, fontWeight:700, letterSpacing:'.06em', color:'#6b7a90', textTransform:'uppercase'}}>Email (optional, for your PDF copy)</label><input type="email" value={signerEmail} onChange={e=>setSignerEmail(e.target.value)} placeholder="you@company.com" style={{width:'100%', padding:'12px 12px', borderRadius:10, border:'1px solid #d7deea', fontSize:15, marginTop:6}} /></div>
            <div style={{marginTop:14, border:'1px solid #d7deea', borderRadius:12, overflow:'hidden', background:'#fff'}}>
              <canvas ref={canvasRef} style={{width:'100%', height:190, display:'block', touchAction:'none', cursor:'crosshair', background:'#fff'}} />
            </div>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:8}}>
              <span style={{fontSize:12, color:'#6b7a90'}}>Sign above, then tap Sign & lock.</span>
              <button type="button" onClick={clear} style={{padding:'7px 12px', borderRadius:999, border:'1px solid #d7deea', background:'#fff', color:'#334', fontWeight:600, fontSize:12}}>Clear</button>
            </div>
            <label style={{display:'flex', gap:10, marginTop:14, fontSize:13, lineHeight:1.5, color:'#1a2438', background:'#f6f8fb', border:'1px solid #e6ebf2', borderRadius:10, padding:12}}>
              <input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)} required style={{marginTop:3, width:16, height:16}} />
              <span>I confirm the attendance / work above is correct and I agree to sign this service report electronically.</span>
            </label>
            <button type="submit" style={{width:'100%', marginTop:14, background:'#0a2a7a', color:'#fff', border:0, borderRadius:12, padding:'14px 16px', fontWeight:800, fontSize:16, boxShadow:'0 4px 12px rgba(10,42,122,.25)'}}>Sign & lock report</button>
            {result && <div style={{marginTop:10, color:'#b42318', fontSize:13, background:'#fef3f2', border:'1px solid #fecdca', padding:10, borderRadius:10}}>{result}</div>}
            <p style={{margin:'10px 0 0', fontSize:11.5, color:'#6b7a90', textAlign:'center'}}>The PDF is generated only after you sign — this page stays easy to read until then.</p>
          </form>
        )}
      </div>
    </div>
  );
}
