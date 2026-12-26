'use client';
import { useEffect, useState } from 'react';
import ReportForm from '@/components/ReportForm';

const API = '';

export default function ReportsPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(''); // '' | pending | signed | cancelled
  const [purposes, setPurposes] = useState<string[]>([]);
  const [lastLink, setLastLink] = useState<Record<string, any>>({});
  const [editing, setEditing] = useState<any|null>(null);
  const [msg, setMsg] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(()=>{
    fetch(`${API}/api/auth/me`, { credentials:'include' }).then(r=>r.json()).then(j=>{ if (j.authenticated && j.user) setIsAdmin(j.user.role==='admin'); }).catch(()=>{});
  }, []);

  const loadPurposes = async () => {
    try{ const r = await fetch(`${API}/api/purposes`, { credentials:'include' }); if (r.ok) { const j=await r.json(); setPurposes(j.purposes||[]); return; } } catch(_){}
    try{ const r = await fetch(`${API}/api/settings`, { credentials:'include' }); if (r.ok) { const j=await r.json(); setPurposes(j.purposes||[]); } } catch(_){}
  };
  const load = async (p=page, search=q, st=status) => {
    const params = new URLSearchParams({ page: String(p), limit: String(limit) });
    if (search.trim()) params.set('q', search.trim());
    if (st) params.set('status', st);
    const r = await fetch(`${API}/api/reports?${params}`, { credentials:'include' });
    if (r.status===401) { location.href='/admin'; return; }
    const j=await r.json();
    setReports(j.reports||[]); setTotal(j.total||0); setTotalPages(j.totalPages||1); setPage(j.page||p);
  };
  useEffect(()=>{ loadPurposes(); load(1,'',''); }, []);
  useEffect(()=>{ load(1,q,status); }, [q,status]);

  const searchNow = (e:React.FormEvent)=>{ e.preventDefault(); load(1,q,status); };
  const goto = (p:number)=>{ if(p<1||p>totalPages) return; load(p,q,status); };

  const del = async (id:string) => {
    if(!confirm('Delete this unsigned report? This cannot be undone.')) return;
    const r=await fetch(`${API}/api/reports/${id}`, { method:'DELETE', credentials:'include'});
    const j=await r.json();
    if(!r.ok) alert(j.error||'Failed'); else { setMsg('Deleted.'); load(page,q,status); }
  };
  const regen = async (id:string) => {
    const r=await fetch(`${API}/api/reports/${id}/regenerate-link`, { method:'POST', credentials:'include'});
    const j=await r.json();
    if(!r.ok) alert(j.error||'Failed'); else setLastLink(m=>({...m, [id]: j}));
  };
  const copy = async (t:string)=>{ await navigator.clipboard.writeText(t); alert('Copied'); };
  const sendWA = async (id:string)=>{
    const d=lastLink[id]; if(!d) return;
    const r=await fetch(`${API}/api/reports/${id}/send-whatsapp`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ token:d.token })});
    const j=await r.json(); alert(j.sent ? 'WhatsApp sent' : j.reason);
  };
  const cancelReport = async (r:any) => {
    const id = r._id||r.id;
    const reason = prompt(`Cancel signed report ${r.reportNo}?\n\nThis keeps the signatures and marks the report CANCELLED on every PDF download. A reason is required (shown on the PDF):`);
    if (reason === null) return;
    if (!reason.trim()) { alert('A cancellation reason is required.'); return; }
    const res = await fetch(`${API}/api/reports/${id}/cancel`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ reason: reason.trim() }) });
    const j = await res.json().catch(()=>({}));
    if (!res.ok) alert(j.error||'Failed to cancel'); else { setMsg(`Report ${r.reportNo} cancelled.`); load(page,q,status); }
  };
  const reinstate = async (r:any) => {
    const id = r._id||r.id;
    if (!confirm(`Reinstate report ${r.reportNo}? It will go back to Signed & locked and the CANCELLED watermark will be removed from future PDF downloads.`)) return;
    const res = await fetch(`${API}/api/reports/${id}/reinstate`, { method:'POST', credentials:'include' });
    const j = await res.json().catch(()=>({}));
    if (!res.ok) alert(j.error||'Failed to reinstate'); else { setMsg(`Report ${r.reportNo} reinstated as signed.`); load(page,q,status); }
  };

  const esc=(s:any)=>String(s??'');

  return (
    <div className="wrap">
      <h1>Reports</h1>
      <p className="muted">{total} report{total!==1?'s':''} total. Search and filter below. Only unsigned reports can be edited or deleted. Signed reports can be cancelled by an admin (reversible).</p>

      <form onSubmit={searchNow} className="card" style={{display:'flex', gap:10, flexWrap:'wrap', alignItems:'end'}}>
        <div style={{flex:'1 1 220px'}}><label>Search</label><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Report no, company, location, purpose…" /></div>
        <div><label>Status</label>
          <select value={status} onChange={e=>setStatus(e.target.value)} style={{width:'100%', padding:'11px 12px', borderRadius:10, border:'1px solid #2b3e5c', background:'#0e1828', color:'#e8eef7'}}>
            <option value="">All</option><option value="pending">Waiting</option><option value="signed">Signed & locked</option><option value="cancelled">Cancelled</option>
          </select>
        </div>
        <button className="primary" type="submit">Search</button>
        <button type="button" onClick={()=>{ setQ(''); setStatus(''); load(1,'',''); }}>Clear</button>
        <a className="btn" href="/admin/reports/new">+ New report</a>
      </form>

      {msg && <div className="notice ok">{msg}</div>}

      {!reports.length ? <p className="muted" style={{marginTop:16}}>No reports match.</p> : reports.map(r=>{
        const rid=r._id||r.id;
        const expired=r.status==='pending' && new Date(r.expiresAt) < new Date();
        const badge=r.status==='signed' ? <span className="badge done">SIGNED & LOCKED</span>
          : r.status==='cancelled' ? <span className="badge exp">CANCELLED</span>
          : expired ? <span className="badge exp">LINK EXPIRED</span>
          : <span className="badge wait">WAITING FOR SIGNATURE</span>;
        const d=lastLink[rid];
        return (
          <div key={rid} className="card">
            {badge}
            <b>{esc(r.reportNo)}</b>
            <div style={{marginTop:6}}><b>{esc(r.companyName||r.clientName)}</b> <span className="muted">{esc(r.location||r.site)}</span></div>
            <p className="muted">Day {esc(r.dayDate||'')} · {esc(r.arrivalTime||'')}–{esc(r.departureTime||'')} · {esc(r.purpose||'')} · {esc(r.sgeRepName||'')}</p>
            <p className="muted" style={{whiteSpace:'pre-wrap'}}>{esc(r.descriptionOfWork||r.workDone)}</p>
            {r.status==='cancelled' && (
              <div className="notice err" style={{margin:'10px 0'}}>
                <b>Cancelled</b>{r.cancelledByName ? <> by <b>{esc(r.cancelledByName)}</b></> : null}
                {r.cancelledAt ? <> on {new Date(r.cancelledAt).toLocaleString('en-GB', { timeZone:'Asia/Singapore' })} (Singapore time)</> : null}
                {r.cancelReason ? <div style={{marginTop:4}}>Reason: {esc(r.cancelReason)}</div> : null}
              </div>
            )}
            <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
              {r.status==='signed' && (
                <>
                  <a className="btn primary" href={`${API}/api/reports/${rid}/pdf`}>Download PDF</a>
                  {isAdmin && <button type="button" onClick={()=>cancelReport(r)} style={{background:'#3a2430', color:'#ffb4c0'}}>Cancel report</button>}
                </>
              )}
              {r.status==='cancelled' && (
                <>
                  <a className="btn" href={`${API}/api/reports/${rid}/pdf`}>Download PDF (watermarked)</a>
                  {isAdmin && <button type="button" onClick={()=>reinstate(r)}>Reinstate</button>}
                </>
              )}
              {r.status==='pending' && (
                <>
                  <button type="button" onClick={()=>setEditing(r)}>Edit</button>
                  <button type="button" onClick={()=>regen(rid)}>Regenerate link</button>
                  <button type="button" onClick={()=>del(rid)} style={{background:'#3a2430', color:'#ffb4c0'}}>Delete</button>
                </>
              )}
            </div>
            {d && <div style={{marginTop:12}}>
              <label>Private signing link</label><div className="mono">{esc(d.link)}</div>
              <label>WhatsApp message</label><div className="mono">{esc(d.message)}</div>
              <a className="btn primary" target="_blank" rel="noopener" href={esc(d.waLink)}>Send by WhatsApp</a>
              <button type="button" onClick={()=>copy(d.link)}>Copy link</button>
              <button type="button" onClick={()=>copy(d.message)}>Copy message</button>
              <button type="button" onClick={()=>sendWA(rid)}>Send via API</button>
            </div>}
          </div>
        );
      })}

      {totalPages>1 && (
        <div style={{display:'flex', gap:8, justifyContent:'center', marginTop:16, flexWrap:'wrap'}}>
          <button disabled={page<=1} onClick={()=>goto(page-1)}>Prev</button>
          <span className="muted" style={{padding:'11px 8px'}}>Page {page} of {totalPages} ({total} total)</span>
          <button disabled={page>=totalPages} onClick={()=>goto(page+1)}>Next</button>
        </div>
      )}

      {editing && (
        <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,.55)', display:'flex', alignItems:'center', justifyContent:'center', padding:16, zIndex:50}}>
          <div style={{background:'#131e30', border:'1px solid #24344d', borderRadius:16, padding:20, maxWidth:780, width:'100%', maxHeight:'90vh', overflow:'auto'}}>
            <h2>Edit {editing.reportNo}</h2>
            <ReportForm
              initial={{...editing, _dayDateISO: editing.dayDate && /^\d{2}\/\d{2}\/\d{4}/.test(editing.dayDate) ? (()=>{const [dd,mm,yy]=editing.dayDate.split('/'); return `${yy}-${mm}-${dd}`})() : editing.dayDate}}
              purposes={purposes}
              submitLabel="Save changes"
              onCancel={()=>setEditing(null)}
              onSubmit={async (data)=>{
                const id=editing._id||editing.id;
                const r=await fetch(`${API}/api/reports/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify(data)});
                const j=await r.json();
                if(!r.ok) return {ok:false, error:j.error};
                load(page,q,status); setEditing(null); return {ok:true};
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
