'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

const API = '';

export default function AdminDashboard() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [user, setUser] = useState<any>(null);
  const [pwd, setPwd] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [isFirstSetup, setIsFirstSetup] = useState(false);
  const [setupName, setSetupName] = useState('');
  const [stats, setStats] = useState<{total:number; pending:number; signed:number; cancelled:number} | null>(null);
  const [recent, setRecent] = useState<any[]>([]);

  const checkAuth = async () => {
    const r = await fetch(`${API}/api/auth/me`, { credentials: 'include' });
    const j = await r.json().catch(()=>({}));
    if (j.authenticated && j.user) { setAuthed(true); setUser(j.user); return; }
    const r2 = await fetch(`${API}/api/admin/me`, { credentials: 'include' });
    const j2 = await r2.json().catch(()=>({}));
    if (j2.authenticated) { setAuthed(true); setUser(j2.user); return; }
    // check if setup needed (no users)
    const r3 = await fetch(`${API}/api/auth/me`, { credentials:'include' }).catch(()=>null);
    setAuthed(false);
    // probe users count via auth/me unauthenticated? use setup hint
    const probe = await fetch(`${API}/api/auth/me`, { credentials:'include' });
    setIsFirstSetup(false);
  };
  useEffect(()=>{ checkAuth(); }, []);

  const loadStats = async () => {
    const r = await fetch(`${API}/api/reports?limit=3`, { credentials: 'include' });
    if (r.status===401 || r.status===403) { setAuthed(false); return; }
    const j = await r.json().catch(()=>({}));
    setRecent(j.reports||[]);
    const [a,b,c] = await Promise.all([
      fetch(`${API}/api/reports?status=pending&limit=1`, { credentials:'include' }).then(x=>x.json()).catch(()=>({total:0})),
      fetch(`${API}/api/reports?status=signed&limit=1`, { credentials:'include' }).then(x=>x.json()).catch(()=>({total:0})),
      fetch(`${API}/api/reports?status=cancelled&limit=1`, { credentials:'include' }).then(x=>x.json()).catch(()=>({total:0})),
    ]);
    setStats({ total: j.total||0, pending: a.total||0, signed: b.total||0, cancelled: c.total||0 });
  };
  useEffect(()=>{ if(authed) loadStats(); }, [authed]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) { setErr('Please enter your email.'); return; }
    const r = await fetch(`${API}/api/auth/login`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ email: email.trim(), password: pwd }) });
    const j = await r.json().catch(()=>({}));
    if (!r.ok) { setErr(j.error||'Login failed'); return; }
    setErr(''); checkAuth();
  };

  const setup = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch(`${API}/api/auth/setup`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ name: setupName, email, password: pwd }) });
    const j = await r.json().catch(()=>({}));
    if (!r.ok) setErr(j.error||'Setup failed'); else { setErr(''); checkAuth(); }
  };

  if (authed===null) return <div className="wrap"><p className="muted">Loading…</p></div>;
  if (!authed) return (
    <div className="wrap">
      <h1>Staff login</h1>
      <p className="muted">Sign in to manage reports. Admins can manage App Settings; colleagues can create reports.</p>
      <div className="card" style={{display:'flex', gap:8, marginBottom:12}}>
        <button type="button" onClick={()=>setIsFirstSetup(false)} style={{flex:1, padding:10, borderRadius:10, border: isFirstSetup?'1px solid #24344d':'1px solid #22b573', background: isFirstSetup?'#131e30':'#0f3524', color:'#e8eef7', fontWeight:600}}>Log in</button>
        <button type="button" onClick={()=>setIsFirstSetup(true)} style={{flex:1, padding:10, borderRadius:10, border: !isFirstSetup?'1px solid #24344d':'1px solid #22b573', background: !isFirstSetup?'#131e30':'#0f3524', color:'#e8eef7', fontWeight:600}}>First-time setup (create admin)</button>
      </div>
      {err && <div className="notice err">{err}</div>}
      {!isFirstSetup ? (
        <form className="card" onSubmit={login}>
          <label>Email <span className="req">*</span></label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" required autoFocus />
          <label>Password <span className="req">*</span></label><input type="password" value={pwd} onChange={e=>setPwd(e.target.value)} required />
          <button className="primary" type="submit">Log in</button>
        </form>
      ) : (
        <form className="card" onSubmit={setup}>
          <h2>Create first admin</h2><p className="muted" style={{fontSize:12}}>Run once to create your admin account. Afterwards staff log in with their own email + password.</p>
          <label>Your name</label><input value={setupName} onChange={e=>setSetupName(e.target.value)} placeholder="Admin Name" />
          <label>Email <span className="req">*</span></label><input value={email} onChange={e=>setEmail(e.target.value)} required placeholder="admin@company.com" />
          <label>Password <span className="req">*</span> <span style={{fontWeight:400}}>(min 8)</span></label><input type="password" value={pwd} onChange={e=>setPwd(e.target.value)} required />
          <button className="primary" type="submit">Create admin & log in</button>
        </form>
      )}
    </div>
  );

  const isAdmin = user?.role === 'admin';

  return (
    <div className="wrap">
      <h1>Dashboard</h1>
      <p className="muted">Signed in as <b style={{color:'#e8eef7'}}>{user?.name||user?.email}</b> · role: <span className="badge" style={{float:'none', background: isAdmin?'#0f3524':'#22334f', color: isAdmin?'#4ade80':'#9db0c7'}}>{user?.role}</span> {!isAdmin && <span className="muted" style={{fontSize:12}}> — App Settings is admin-only</span>}</p>

      {stats && (
        <div style={{display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginTop:16}}>
          <div className="card" style={{margin:0, textAlign:'center'}}>
            <div style={{fontSize:28, fontWeight:800}}>{stats.total}</div><div className="muted" style={{fontSize:13}}>Total reports</div>
          </div>
          <div className="card" style={{margin:0, textAlign:'center'}}>
            <div style={{fontSize:28, fontWeight:800, color:'#ffd166'}}>{stats.pending}</div><div className="muted" style={{fontSize:13}}>Waiting for signature</div>
          </div>
          <div className="card" style={{margin:0, textAlign:'center'}}>
            <div style={{fontSize:28, fontWeight:800, color:'#4ade80'}}>{stats.signed}</div><div className="muted" style={{fontSize:13}}>Signed & locked</div>
          </div>
          <div className="card" style={{margin:0, textAlign:'center'}}>
            <div style={{fontSize:28, fontWeight:800, color:'#ff8f9c'}}>{stats.cancelled}</div><div className="muted" style={{fontSize:13}}>Cancelled</div>
          </div>
        </div>
      )}

      <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginTop:16}}>
        <Link href="/admin/reports/new" className="card" style={{margin:0, textDecoration:'none', display:'block'}}>
          <h2 style={{margin:0, color:'#e8eef7'}}>＋ New report</h2><p className="muted" style={{margin:'6px 0 0'}}>Create a report — staff & admin</p>
        </Link>
        <Link href="/admin/reports" className="card" style={{margin:0, textDecoration:'none', display:'block'}}>
          <h2 style={{margin:0, color:'#e8eef7'}}>Reports →</h2><p className="muted" style={{margin:'6px 0 0'}}>Search, edit, delete unsigned</p>
        </Link>
        {isAdmin ? (
          <Link href="/admin/settings" className="card" style={{margin:0, textDecoration:'none', display:'block'}}>
            <h2 style={{margin:0, color:'#e8eef7'}}>App Settings →</h2><p className="muted" style={{margin:'6px 0 0'}}>Purpose types & staff accounts (admin only)</p>
          </Link>
        ) : (
          <div className="card" style={{margin:0, opacity:.6}}>
            <h2 style={{margin:0}}>App Settings</h2><p className="muted" style={{margin:'6px 0 0'}}>Admin only — ask your admin to manage purposes or staff</p>
          </div>
        )}
        <div className="card" style={{margin:0}}>
          <h2 style={{margin:0}}>Signing link</h2><p className="muted" style={{margin:'6px 0 0'}}>Clients open <code className="code-inline">/s/&lt;token&gt;</code></p>
        </div>
      </div>

      {recent.length>0 && (
        <div className="card">
          <h2>Recent reports</h2>
          {recent.map((r:any)=>(
            <div key={r._id||r.id} style={{display:'flex', justifyContent:'space-between', gap:12, padding:'8px 0', borderBottom:'1px solid #1e2c44', fontSize:14}}>
              <span><b>{r.reportNo}</b> — {r.companyName||r.clientName} <span className="muted">· {r.purpose||''}</span></span>
              <span className={`badge ${r.status==='signed'?'done':r.status==='cancelled'?'exp':'wait'}`} style={{float:'none'}}>{r.status==='signed'?'SIGNED':r.status==='cancelled'?'CANCELLED':'WAITING'}</span>
            </div>
          ))}
          <div style={{marginTop:12}}><Link className="btn" href="/admin/reports">View all reports</Link></div>
        </div>
      )}
    </div>
  );
}
