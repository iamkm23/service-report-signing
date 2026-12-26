'use client';
import { useEffect, useState } from 'react';
const API = '';

export default function SettingsPage() {
  const [purposes, setPurposes] = useState<string[]>([]);
  const [newPurpose, setNewPurpose] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyMsg, setCompanyMsg] = useState('');
  const [companyErr, setCompanyErr] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [authed, setAuthed] = useState<boolean|null>(null);
  const [role, setRole] = useState<string|null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [newUser, setNewUser] = useState({ name:'', email:'', password:'', role:'staff' as 'staff'|'admin' });
  const [userMsg, setUserMsg] = useState('');
  const [userErr, setUserErr] = useState('');

  const check = async () => {
    const r = await fetch(`${API}/api/auth/me`, { credentials:'include' });
    const j = await r.json().catch(()=>({}));
    if (!j.authenticated) {
      const r2 = await fetch(`${API}/api/admin/me`, { credentials:'include' });
      const j2 = await r2.json().catch(()=>({}));
      if (!j2.authenticated) { location.href='/admin'; return; }
      if (j2.user?.role !== 'admin') { location.href='/admin'; return; }
      setRole(j2.user.role); setAuthed(true); return;
    }
    if (j.user?.role !== 'admin') { location.href='/admin'; return; }
    setRole(j.user.role); setAuthed(true);
  };
  const load = async () => {
    const r = await fetch(`${API}/api/settings`, { credentials:'include' });
    if (r.ok) { const j=await r.json(); setPurposes(j.purposes||[]); setCompanyName(j.companyName||''); }
    else if (r.status===403) { setErr('Admin only — you are signed in as staff. Ask your admin to manage purposes.'); }
  };
  const loadUsers = async () => {
    const r = await fetch(`${API}/api/auth/users`, { credentials:'include' });
    if (r.ok) { const j=await r.json(); setUsers(j.users||[]); }
  };
  useEffect(()=>{ check().then(()=>{ load(); loadUsers(); }); }, []);

  const add = async () => {
    const p=newPurpose.trim(); if(!p) return;
    const r=await fetch(`${API}/api/settings/purposes`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ purpose:p })});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){ setErr(j.error||'Failed'); setMsg(''); } else { setPurposes(j.purposes); setNewPurpose(''); setMsg('Added.'); setErr(''); }
  };
  const del = async (name:string) => {
    if(!confirm(`Delete "${name}"?`)) return;
    const r=await fetch(`${API}/api/settings/purposes/${encodeURIComponent(name)}`, { method:'DELETE', credentials:'include'});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){ setErr(j.error||'Failed'); } else { setPurposes(j.purposes); setMsg('Deleted.'); setErr(''); }
  };

  const addUser = async () => {
    setUserErr(''); setUserMsg('');
    const r = await fetch(`${API}/api/auth/users`, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify(newUser)});
    const j = await r.json().catch(()=>({}));
    if (!r.ok) setUserErr(j.error||'Failed'); else { setUserMsg(`Created ${j.user.email} as ${j.user.role}.`); setNewUser({ name:'', email:'', password:'', role:'staff' }); loadUsers(); }
  };
  const removeUser = async (id:string) => {
    if(!confirm('Delete this user?')) return;
    const r = await fetch(`${API}/api/auth/users/${id}`, { method:'DELETE', credentials:'include'});
    const j = await r.json().catch(()=>({}));
    if(!r.ok) setUserErr(j.error||'Failed'); else { setUserMsg('Deleted.'); loadUsers(); }
  };

  if(authed===null) return <div className="wrap"><p className="muted">Loading…</p></div>;
  return (
    <div className="wrap">
      <h1>App Settings <span className="badge done" style={{float:'none', fontSize:11}}>Admin only</span></h1>
      <p className="muted">Only admins can manage these. Colleagues with staff role can create and sign reports but cannot change purposes or manage staff.</p>

      <div className="card">
        <h2>Company</h2>
        <p className="muted">This is the placeholder company name shown on PDFs and the home page. Users change it here — no rebuild needed. Also set via <code className="code-inline">COMPANY_NAME</code> in .env as fallback.</p>
        <div style={{display:'flex', gap:8, marginTop:12}}>
          <input value={companyName} onChange={e=>setCompanyName(e.target.value)} placeholder="e.g. Your Company Pte Ltd" style={{flex:1}} />
          <button className="primary" type="button" onClick={async()=>{
            setCompanyErr(''); setCompanyMsg('');
            const r=await fetch(`${API}/api/settings`, { method:'PUT', headers:{'Content-Type':'application/json'}, credentials:'include', body: JSON.stringify({ companyName })});
            const j=await r.json().catch(()=>({}));
            if(!r.ok) setCompanyErr(j.error||'Failed'); else { setCompanyMsg('Saved.'); setCompanyErr(''); }
          }}>Save company</button>
        </div>
        {companyMsg && <div className="notice ok" style={{marginTop:10}}>{companyMsg}</div>}
        {companyErr && <div className="notice err" style={{marginTop:10}}>{companyErr}</div>}
      </div>

      <div className="card">
        <h2>Purpose types</h2>
        <p className="muted">Used in the Purpose dropdown when creating or editing a report. Keep at least one.</p>
        <div style={{display:'flex', gap:8, flexWrap:'wrap', marginTop:12}}>
          {purposes.map(p=> (
            <span key={p} style={{background:'#22334f', border:'1px solid #2b3e5c', borderRadius:999, padding:'6px 6px 6px 12px', fontSize:13, display:'inline-flex', gap:8, alignItems:'center'}}>
              {p} <button onClick={()=>del(p)} aria-label={`Delete ${p}`} style={{background:'#3a2430', border:0, color:'#ffb4c0', borderRadius:999, width:22, height:22, display:'inline-flex', alignItems:'center', justifyContent:'center', lineHeight:1, padding:0, cursor:'pointer', fontWeight:700, fontSize:14, flexShrink:0}}>×</button>
            </span>
          ))}
        </div>
        <div style={{display:'flex', gap:8, marginTop:16}}>
          <input value={newPurpose} onChange={e=>setNewPurpose(e.target.value)} placeholder="New purpose e.g. Warranty Repair" style={{flex:1}} onKeyDown={e=> e.key==='Enter' && (e.preventDefault(), add())} />
          <button className="primary" type="button" onClick={add}>Add purpose</button>
        </div>
        {msg && <div className="notice ok" style={{marginTop:10}}>{msg}</div>}
        {err && <div className="notice err" style={{marginTop:10}}>{err}</div>}
      </div>

      <div className="card">
        <h2>Staff management</h2>
        <p className="muted">Create accounts for colleagues. <b>Staff</b> can create/edit their own reports and sign. <b>Admin</b> can also manage App Settings and all reports. Keep at least one admin.</p>
        <div style={{display:'grid', gap:12, marginTop:12, maxWidth:520}}>
          <div><label style={{marginTop:0}}>Name</label><input value={newUser.name} onChange={e=>setNewUser({...newUser, name:e.target.value})} placeholder="Name (e.g. John)" /></div>
          <div><label style={{marginTop:0}}>Email <span className="req">*</span></label><input value={newUser.email} onChange={e=>setNewUser({...newUser, email:e.target.value})} placeholder="Email (login)" /></div>
          <div><label style={{marginTop:0}}>Password <span className="req">*</span></label><input type="password" value={newUser.password} onChange={e=>setNewUser({...newUser, password:e.target.value})} placeholder="Password (min 8 chars)" /></div>
          <label>Role <select value={newUser.role} onChange={e=>setNewUser({...newUser, role:e.target.value as any})} style={{marginLeft:8, padding:'8px 10px', borderRadius:8, border:'1px solid #2b3e5c', background:'#0e1828', color:'#e8eef7'}}><option value="staff">Staff — can create reports</option><option value="admin">Admin — can manage settings & staff</option></select></label>
          <button className="primary" type="button" onClick={addUser}>Create user</button>
          {userMsg && <div className="notice ok">{userMsg}</div>}
          {userErr && <div className="notice err">{userErr}</div>}
        </div>
        <div style={{marginTop:16}}>
          {users.map(u=>(
            <div key={u._id} style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, padding:'8px 0', borderBottom:'1px solid #1e2c44', fontSize:13}}>
              <span><b>{u.name}</b> <span className="muted">{u.email}</span> <span className="badge" style={{float:'none', background: u.role==='admin'?'#0f3524':'#22334f', color: u.role==='admin'?'#4ade80':'#9db0c7'}}>{u.role}</span> {!u.isActive && <span className="badge exp" style={{float:'none'}}>disabled</span>}</span>
              <button onClick={()=>removeUser(u._id)} style={{background:'#3a2430', color:'#ffb4c0', border:0, borderRadius:8, padding:'6px 10px', cursor:'pointer'}}>Delete</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>How it works</h2>
        <ul className="muted" style={{lineHeight:1.7, fontSize:13}}>
          <li><b>Admin</b>: Dashboard, Reports (all), <b>App Settings</b> (purposes + staff management).</li>
          <li><b>Staff</b>: Dashboard, Reports (create & edit own pending reports, sign), <b>no App Settings</b>.</li>
          <li>First-time: use <b>First-time setup</b> on the login screen to create the first admin, or set <code className="code-inline">ADMIN_EMAIL</code> / <code className="code-inline">ADMIN_PASSWORD</code> and an admin is auto-seeded.</li>
        </ul>
      </div>
    </div>
  );
}
