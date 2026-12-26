'use client';
import { useEffect, useState } from 'react';

export default function Home() {
  const [company, setCompany] = useState('Service Report Signing');
  useEffect(() => {
    fetch('/api/company').then(r=>r.json()).then(j=>{ if(j.companyName) setCompany(j.companyName); }).catch(()=>{});
  }, []);
  return (
    <div className="wrap">
      <h1>{company}</h1>
      <p className="muted">Service report signing. Staff: <a href="/admin">open the dashboard</a>. Clients: please use the private signing link sent to you.</p>
    </div>
  );
}
