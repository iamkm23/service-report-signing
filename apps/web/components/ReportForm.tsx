"use client";
import { useEffect, useRef, useState } from "react";

function timeOptions() {
  const opts: string[] = [""];
  for (let h = 0; h < 24; h++)
    for (const m of [0, 30])
      opts.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  return opts;
}
const TIMES = timeOptions();
function toMin(t: string) {
  if (!t || !t.includes(":")) return NaN;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
function calcTotal(a: string, d: string, tr: string) {
  const av = toMin(a),
    dv = toMin(d);
  if (isNaN(av) || isNaN(dv)) return "";
  const diff = dv - av;
  if (diff <= 0) return "";
  const t = parseFloat(String(tr).trim());
  const tot = diff / 60 + (isNaN(t) ? 0 : t);
  return String(parseFloat(tot.toFixed(2)));
}

type Props = {
  initial?: any;
  purposes: string[];
  submitLabel: string;
  onSubmit: (data: any) => Promise<{ ok: boolean; error?: string }>;
  onCancel?: () => void;
};

export default function ReportForm({
  initial,
  purposes,
  submitLabel,
  onSubmit,
  onCancel,
}: Props) {
  const [form, setForm] = useState<any>(() => ({
    companyName: initial?.companyName || initial?.clientName || "",
    clientPhone: initial?.clientPhone || "",
    location: initial?.location || initial?.site || "",
    arrivalTime: initial?.arrivalTime || "",
    departureTime: initial?.departureTime || "",
    travellingHour: initial?.travellingHour || "",
    dayDate: initial?._dayDateISO || "",
    totalHour: initial?.totalHour || "",
    purpose: initial?.purpose || "",
    initialCondition: initial?.initialCondition || "",
    descriptionOfWork: initial?.descriptionOfWork || "",
    recommendation: initial?.recommendation || initial?.remarks || "",
    sgeRepName:
      initial?.sgeRepName || initial?.resRepName || initial?.technician || "",
    sgeRepTitle: initial?.sgeRepTitle || initial?.resRepTitle || "",
    clientRepName: initial?.clientRepName || "",
    clientRepTitle: initial?.clientRepTitle || "",
    expiryDays: initial?.expiryDays || 30,
    resSignaturePng: initial?.resSignaturePng || "",
  }));
  const [err, setErr] = useState("");
  const [timeErr, setTimeErr] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasInk = useRef(false);
  const [hasExistingSig] = useState(!!(initial?.hasResSignature || initial?.resSignaturePng));

  // prepare dayDate ISO if initial is DD/MM/YYYY
  useEffect(() => {
    if (
      initial?.dayDate &&
      /^\d{2}\/\d{2}\/\d{4}/.test(initial.dayDate) &&
      !form.dayDate
    ) {
      const [dd, mm, yy] = initial.dayDate.split("/");
      setForm((f: any) => ({ ...f, dayDate: `${yy}-${mm}-${dd}` }));
    }
  }, []);

  useEffect(() => {
    const e =
      form.arrivalTime &&
      form.departureTime &&
      toMin(form.departureTime) <= toMin(form.arrivalTime)
        ? "Departure time must be after arrival time."
        : "";
    setTimeErr(e);
    const t = calcTotal(
      form.arrivalTime,
      form.departureTime,
      form.travellingHour,
    );
    if (t !== "" && t !== form.totalHour)
      setForm((f: any) => ({ ...f, totalHour: t }));
  }, [form.arrivalTime, form.departureTime, form.travellingHour]);

  // Company signature pad
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111827";
    let drawing = false,
      last: { x: number; y: number } | null = null;
    const pos = (e: any) => {
      const r = canvas.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return {
        x: ((p.clientX - r.left) * canvas.width) / r.width,
        y: ((p.clientY - r.top) * canvas.height) / r.height,
      };
    };
    const start = (e: any) => {
      drawing = true;
      last = pos(e);
      e.preventDefault();
    };
    const move = (e: any) => {
      if (!drawing || !last) return;
      const p = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      hasInk.current = true;
      e.preventDefault();
    };
    const end = () => {
      drawing = false;
    };
    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    canvas.addEventListener("touchstart", start, { passive: false } as any);
    canvas.addEventListener("touchmove", move, { passive: false } as any);
    canvas.addEventListener("touchend", end);
    return () => {
      canvas.removeEventListener("mousedown", start);
      canvas.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
    };
  }, []);

  const clearSig = () => {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    hasInk.current = false;
    setForm((f: any) => ({ ...f, resSignaturePng: "" }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (timeErr) {
      setErr(timeErr);
      return;
    }
    if (
      form.arrivalTime &&
      form.departureTime &&
      toMin(form.departureTime) <= toMin(form.arrivalTime)
    ) {
      setErr("Departure time must be after arrival time.");
      return;
    }
    if (!form.purpose?.trim()) {
      setErr("Purpose is required. Please select a purpose.");
      return;
    }
    if (!form.arrivalTime?.trim()) {
      setErr("Arrival time is required.");
      return;
    }
    if (!form.departureTime?.trim()) {
      setErr("Departure time is required.");
      return;
    }
    if (!form.dayDate?.trim()) {
      setErr("Day / Date is required.");
      return;
    }
    if (!form.initialCondition?.trim()) {
      setErr("Initial Condition / Problem is required.");
      return;
    }
    if (!form.descriptionOfWork?.trim()) {
      setErr("Description of Work is required.");
      return;
    }
    if (!form.sgeRepName?.trim()) {
      setErr("Company Representative name is required.");
      return;
    }
    if (!form.sgeRepTitle?.trim()) {
      setErr("Company Representative title is required.");
      return;
    }
    if (!form.clientRepName?.trim()) {
      setErr("Client Representative name is required.");
      return;
    }
    if (!form.clientRepTitle?.trim()) {
      setErr("Client Representative title is required.");
      return;
    }
    // Company must sign: require canvas ink or existing sig
    let sig = form.resSignaturePng;
    if (hasInk.current && canvasRef.current)
      sig = canvasRef.current.toDataURL("image/png");
    if (!sig || !String(sig).startsWith("data:image/png;base64,")) {
      if (!hasExistingSig) {
        setErr("Please sign as Company Representative before creating.");
        return;
      }
    }
    setErr("");
    const payload = { ...form, resSignaturePng: sig || form.resSignaturePng };
    const res = await onSubmit(payload);
    if (!res.ok) setErr(res.error || "Failed");
  };

  return (
    <form onSubmit={submit} className="card">
      <div className="grid">
        <div>
          <label>CLIENT COMPANY NAME <span className="req">*</span></label>
          <input
            value={form.companyName}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
            required
            placeholder="Client company e.g. ABC Pte Ltd"
          />
        </div>
        <div>
          <label>Client WhatsApp (for link)</label>
          <input
            value={form.clientPhone}
            onChange={(e) => setForm({ ...form, clientPhone: e.target.value })}
            placeholder="+65 9123 4567"
          />
        </div>
      </div>
      <label>LOCATION</label>
      <input
        value={form.location}
        onChange={(e) => setForm({ ...form, location: e.target.value })}
        placeholder="For CR116 Ang Mo Kio Ave 3"
      />
      <div className="grid">
        <div>
          <label>ARRIVAL TIME <span className="req">*</span></label>
          <select
            value={form.arrivalTime}
            onChange={(e) => setForm({ ...form, arrivalTime: e.target.value })}
            required
            style={{
              width: "100%",
              padding: "11px 12px",
              borderRadius: 10,
              border: "1px solid #2b3e5c",
              background: "#0e1828",
              color: "#e8eef7",
              fontSize: 15,
            }}
          >
            {TIMES.map((t) => (
              <option key={"a" + t} value={t}>
                {t || "— select —"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>DEPARTURE TIME <span className="req">*</span></label>
          <select
            value={form.departureTime}
            onChange={(e) =>
              setForm({ ...form, departureTime: e.target.value })
            }
            required
            style={{
              width: "100%",
              padding: "11px 12px",
              borderRadius: 10,
              border:
                form.departureTime &&
                form.arrivalTime &&
                toMin(form.departureTime) <= toMin(form.arrivalTime)
                  ? "1px solid #ff6b6b"
                  : "1px solid #2b3e5c",
              background: "#0e1828",
              color: "#e8eef7",
              fontSize: 15,
            }}
          >
            {TIMES.map((t) => (
              <option key={"d" + t} value={t}>
                {t || "— select —"}
              </option>
            ))}
          </select>
          {timeErr && (
            <div style={{ color: "#ff8a9a", fontSize: 12, marginTop: 4 }}>
              {timeErr}
            </div>
          )}
        </div>
        <div>
          <label>TRAVELLING HOUR</label>
          <input
            type="number"
            step="0.5"
            min="0"
            value={form.travellingHour}
            onChange={(e) =>
              setForm({ ...form, travellingHour: e.target.value })
            }
            placeholder="1"
          />
        </div>
        <div>
          <label>DAY / DATE <span className="req">*</span></label>
          <input
            type="date"
            value={form.dayDate}
            onChange={(e) => setForm({ ...form, dayDate: e.target.value })}
            required
          />
        </div>
        <div>
          <label>TOTAL HOUR (auto)</label>
          <input
            value={form.totalHour}
            readOnly
            placeholder="—"
            style={{
              background: "#0a1220",
              color: "#9db0c7",
              cursor: "not-allowed",
            }}
          />
        </div>
        <div>
          <label>PURPOSE <span className="req">*</span></label>
          <select
            value={form.purpose}
            onChange={(e) => setForm({ ...form, purpose: e.target.value })}
            required
            style={{
              width: "100%",
              padding: "11px 12px",
              borderRadius: 10,
              border: "1px solid #2b3e5c",
              background: "#0e1828",
              color: "#e8eef7",
              fontSize: 15,
            }}
          >
            <option value="">— select —</option>
            {purposes.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Company Representative name <span className="req">*</span></label>
          <input
            value={form.sgeRepName}
            onChange={(e) => setForm({ ...form, sgeRepName: e.target.value })}
            placeholder="Supervisor Name"
            required
          />
        </div>
        <div>
          <label>Company Representative Title <span className="req">*</span></label>
          <input
            value={form.sgeRepTitle}
            onChange={(e) => setForm({ ...form, sgeRepTitle: e.target.value })}
            placeholder="Engineer"
            required
          />
        </div>
        <div>
          <label>Client Representative name <span className="req">*</span></label>
          <input
            value={form.clientRepName}
            onChange={(e) =>
              setForm({ ...form, clientRepName: e.target.value })
            }
            placeholder="Manager Name"
            required
          />
        </div>
        <div>
          <label>Client Representative Title <span className="req">*</span></label>
          <input
            value={form.clientRepTitle}
            onChange={(e) =>
              setForm({ ...form, clientRepTitle: e.target.value })
            }
            placeholder="Manager"
            required
          />
        </div>
        {!initial && (
          <div>
            <label>Link valid for (days)</label>
            <input
              type="number"
              value={form.expiryDays}
              onChange={(e) =>
                setForm({ ...form, expiryDays: Number(e.target.value) })
              }
              min={1}
              max={365}
            />
          </div>
        )}
      </div>

      <div
        style={{
          marginTop: 14,
          background: "#0e1828",
          border: "1px solid #24344d",
          borderRadius: 12,
          padding: 12,
        }}
      >
        <label style={{ margin: 0, fontWeight: 700 }}>
          Company Representative signature <span className="req">*</span>
        </label>
        <p className="muted" style={{ fontSize: 12, margin: "4px 0 8px" }}>
          Sign below as the company certifying the work. This will be embedded in
          the PDF.
        </p>
        <canvas
          ref={canvasRef}
          width={760}
          height={260}
          style={{
            width: "100%",
            height: 130,
            background: "#fff",
            borderRadius: 10,
            touchAction: "none",
            cursor: "crosshair",
            display: "block",
          }}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 8,
          }}
        >
          <span className="muted" style={{ fontSize: 11 }}>
            {hasExistingSig && !hasInk.current
              ? "Existing signature will be kept unless you re-draw."
              : "Draw with finger/mouse."}
          </span>
          <button
            type="button"
            onClick={clearSig}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #2b3e5c",
              background: "#131e30",
              color: "#9db0c7",
              fontSize: 12,
            }}
          >
            Clear
          </button>
        </div>
      </div>

      <label>INITIAL CONDITION / PROBLEM <span className="req">*</span></label>
      <textarea
        value={form.initialCondition}
        onChange={(e) => setForm({ ...form, initialCondition: e.target.value })}
        placeholder="Shutdown TF No.1 for extension of 22kV panel."
        required
      />
      <label>DESCRIPTION OF WORK <span className="req">*</span></label>
      <textarea
        value={form.descriptionOfWork}
        onChange={(e) =>
          setForm({ ...form, descriptionOfWork: e.target.value })
        }
        required
        placeholder="LEW attendance…"
      />
      <label>RECOMMENDATION / REMARKS</label>
      <textarea
        value={form.recommendation}
        onChange={(e) => setForm({ ...form, recommendation: e.target.value })}
        placeholder="-"
      />
      {err && <div className="notice err">{err}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="primary" type="submit">
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
