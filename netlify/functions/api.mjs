import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { load, change, remind, due, eligible, today, addMonths } from "../lib/core.mjs";

const users = {
  admin: { role: "admin", name: "Admin", pw: () => process.env.ADMIN_PASSWORD || "Admin#2026" },
  jayp: { role: "jp", name: "JP", pw: () => process.env.JP_PASSWORD || "JP2026" },
};
const sign = (s, k) => createHmac("sha256", k).update(s).digest("base64url");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const json = (b, status = 200) => Response.json(b, { status, headers: { "cache-control": "no-store" } });
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const view = (db, u) => ({ user: u, today: today(), log: db.log.slice(0, 5), employees: db.employees.map((e) => ({ ...e, due: due(e), eligible: eligible(e) })) });

export default async (req) => {
  try {
    const b = await req.json();
    const { data } = await load();
    if (b.action === "login") {
      const key = String(b.username || "").trim().toLowerCase();
      const u = Object.hasOwn(users, key) && users[key];
      if (!u || !same(String(b.password || ""), u.pw())) return json({ error: "Wrong username or password." }, 401);
      const body = `${key}.${Date.now() + 12 * 36e5}`;
      return json({ token: `${body}.${sign(body, data.secret + u.pw())}` });
    }
    const [key, exp, sig] = String(b.token || "").split(".");
    const u = Object.hasOwn(users, key) && users[key];
    if (!u || !(+exp > Date.now()) || !same(sig || "", sign(`${key}.${exp}`, data.secret + u.pw()))) return json({ error: "Please sign in again." }, 401);
    const who = { name: u.name, role: u.role };
    if (b.action === "list") return json(view(data, who));
    need(u.role === "admin" || b.action === "suggest", "Only Admin can do that.");
    if (b.action === "remind") {
      const sent = await remind(false, u.name);
      return json({ ...view((await load()).data, who), sent });
    }
    const db = await change((db) => {
      const note = (e, text, at = today()) => e.history.push({ at, by: u.name, text });
      const rate = (v) => { const n = Number(v); need(n > 0 && n < 1000, "Enter a valid pay rate."); return Math.round(n * 100) / 100; };
      if (b.action === "add") {
        const name = String(b.name || "").trim();
        need(name && isDate(b.doj), "Name and date of join are required.");
        const e = { id: randomUUID(), name, doj: b.doj, rate: rate(b.rate), prev: null, inc: "", jp: "", comment: "", terminated: "", reminded: "", added: true, history: [] };
        note(e, `Added at $${e.rate.toFixed(2)}, joined ${e.doj}`);
        db.employees.push(e);
        return;
      }
      const e = db.employees.find((x) => x.id === b.id);
      need(e, "Employee not found.");
      if (b.action === "suggest") {
        const v = String(b.jp ?? "").slice(0, 500);
        if (v !== e.jp) { e.jp = v; note(e, `JP suggestion: ${v || "(cleared)"}`); }
      } else if (b.action === "defer") {
        const n = Number(b.months);
        need(Number.isInteger(n) && n >= 0 && n <= 12, "Choose 1 to 12 months.");
        need(!e.terminated && (n ? eligible(e) : e.defer), "This employee's review can't be changed.");
        e.defer = n ? addMonths(today(), n) : "";
        note(e, n ? `Review postponed ${n} month(s), to ${e.defer}` : "Postponement cancelled");
      } else if (b.action === "increase") {
        need(isDate(b.date), "Enter the increase date.");
        need(b.date >= (e.inc || e.doj) && b.date <= today(), "The date must be between the last increase (or join date) and today. Use Edit to correct older records.");
        const n = rate(b.rate);
        note(e, `Pay rate $${e.rate.toFixed(2)} to $${n.toFixed(2)}, effective ${b.date}${e.jp ? `. JP suggestion was: ${e.jp}` : ""}`);
        Object.assign(e, { prev: e.rate, rate: n, inc: b.date, jp: "", defer: "" });
      } else if (b.action === "edit") {
        const next = { name: String(b.name || "").trim(), doj: b.doj, inc: b.inc || "", rate: rate(b.rate) };
        need(next.name && isDate(next.doj) && (!next.inc || isDate(next.inc)), "Check the name and dates.");
        const labels = { name: "Name", doj: "Date of join", inc: "Increase date", rate: "Rate (correction)" };
        for (const k in labels) if (next[k] !== e[k]) note(e, `${labels[k]}: ${e[k] || "blank"} to ${next[k] || "blank"}`);
        if (next.doj !== e.doj || next.inc !== e.inc) e.defer = "";
        Object.assign(e, next);
      } else if (b.action === "terminate") {
        need(isDate(b.date), "Enter the termination date.");
        e.terminated = b.date; note(e, `Terminated effective ${b.date}`);
      } else if (b.action === "reinstate") {
        e.terminated = ""; note(e, "Reinstated");
      } else need(false, "Unknown action.");
    });
    return json(view(db, who));
  } catch (err) {
    return json({ error: err.message }, 400);
  }
};
export const config = { path: "/api" };
