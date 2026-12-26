'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ReportForm from '@/components/ReportForm';

const API = '';

export default function NewReportPage() {
  const [purposes, setPurposes] = useState<string[]>([]);
  const [done, setDone] = useState<any>(null);
  const router = useRouter();

  useEffect(()=>{
    (async()=>{
      const r=await fetch(`${API}/api/admin/me`, {credentials:'include'});
      const j=await r.json();
      if(!j.authenticated) location.href='/admin';
      // prefer public /api/purposes so staff can load without admin; fall back to /api/settings
      let purposesLoaded=false;
      try{ const r2=await fetch(`${API}/api/purposes`, {credentials:'include'}); if(r2.ok){ const j2=await r2.json(); setPurposes(j2.purposes||[]); purposesLoaded=true; } } catch(_){ }
      if(!purposesLoaded){ try{ const r2=await fetch(`${API}/api/settings`, {credentials:'include'}); if(r2.ok){ const j2=await r2.json(); setPurposes(j2.purposes||[]); } } catch(_){ } }
    })();
  }, []);

  return (
    <div className="wrap">
      <h1>New service report</h1>
      <p className="muted"><a href="/admin/reports">← Back to reports</a> · Fill the form exactly like the paper — PDF and signing page will match.</p>

      {!done ? (
        <ReportForm
          purposes={purposes}
          submitLabel="Create report & signing link"
          onSubmit={async (data)=>{
            const r=await fetch(`${API}/api/reports`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify(data)});
            const j=await r.json();
            if(!r.ok) return {ok:false, error:j.error};
            setDone(j);
            return {ok:true};
          }}
        />
      ) : (
        <div className="card">
          <div className="notice ok">Report <b>{done.report.reportNo}</b> created.</div>
          <label>Private signing link (only shown once)</label><div className="mono">{done.link}</div>
          <label>WhatsApp message</label><div className="mono">{done.message}</div>
          <div style={{display:'flex', gap:8, flexWrap:'wrap', marginTop:8}}>
            <a className="btn primary" target="_blank" rel="noopener" href={done.waLink}>Send by WhatsApp</a>
            <button type="button" onClick={async()=>{ await navigator.clipboard.writeText(done.link); alert('Copied'); }}>Copy link</button>
            <button type="button" onClick={()=>router.push('/admin/reports')}>Go to reports</button>
          </div>
        </div>
      )}
    </div>
  );
}
