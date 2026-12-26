"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const API = '';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch(`${API}/api/auth/me`, { credentials: "include" });
      const j = await r.json().catch(() => ({}));
      if (j.authenticated && j.user) {
        setRole(j.user.role || null);
        setUser(j.user);
      } else {
        // fallback to legacy admin/me
        const r2 = await fetch(`${API}/api/admin/me`, {
          credentials: "include",
        });
        const j2 = await r2.json().catch(() => ({}));
        if (j2.authenticated) {
          setRole(j2.user?.role || "admin");
          setUser(j2.user);
        }
      }
    })();
  }, [pathname]);

  const isActive = (p: string) =>
    pathname === p || pathname.startsWith(p + "/");
  const linkStyle = (active: boolean): React.CSSProperties => ({
    padding: "9px 14px",
    borderRadius: 10,
    textDecoration: "none",
    fontWeight: 600,
    fontSize: 14,
    background: active ? "#22b573" : "#131e30",
    color: active ? "#06281a" : "#9db0c7",
    border: "1px solid " + (active ? "#22b573" : "#24344d"),
  });
  const logout = async () => {
    await fetch(`${API}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    await fetch(`${API}/api/admin/logout`, {
      method: "POST",
      credentials: "include",
    });
    location.href = "/admin";
  };
  const isAdmin = role === "admin";
  return (
    <div>
      <nav
        style={{
          background: "#0b1220",
          borderBottom: "1px solid #24344d",
          position: "sticky",
          top: 0,
          zIndex: 10,
        }}
      >
        <div
          className="wrap"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "12px 18px",
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontWeight: 800,
              fontSize: 15,
              color: "#e8eef7",
              marginRight: 8,
            }}
          >
            Service Report
          </span>
          <Link
            href="/admin"
            style={linkStyle(isActive("/admin") && pathname === "/admin")}
          >
            Dashboard
          </Link>
          <Link
            href="/admin/reports"
            style={linkStyle(isActive("/admin/reports"))}
          >
            Reports
          </Link>
          {isAdmin && (
            <Link
              href="/admin/settings"
              style={linkStyle(isActive("/admin/settings"))}
            >
              App Settings
            </Link>
          )}
          <span style={{ flex: 1 }} />
          {user && (
            <span
              style={{
                fontSize: 12,
                color: "#9db0c7",
                background: "#131e30",
                border: "1px solid #24344d",
                padding: "6px 10px",
                borderRadius: 999,
              }}
            >
              {user.name || user.email} · {role}
            </span>
          )}
          {role && (
            <button
              onClick={logout}
              style={{
                background: "transparent",
                border: "1px solid #24344d",
                color: "#9db0c7",
                padding: "8px 12px",
                borderRadius: 10,
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              Log out
            </button>
          )}
        </div>
      </nav>
      {children}
    </div>
  );
}
