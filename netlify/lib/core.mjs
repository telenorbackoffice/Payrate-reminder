import { getStore } from "@netlify/blobs";
import nodemailer from "nodemailer";
import { randomBytes } from "node:crypto";
import seed from "./seed.json" with { type: "json" };

const TO = ["jayp@paktelusa.com", "telenor.servicecentre@gmail.com"];
const FROM = "telenor.servicecentre@gmail.com";
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
export function addMonths(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
export const due = (e) => e.defer || addMonths(e.inc || e.doj, 6);
export const eligible = (e) => !e.terminated && due(e) <= today();
const store = () => getStore({ name: "payrate", consistency: "strong" });

export async function load() {
  let r = await store().getWithMetadata("db", { type: "json" });
  if (!r) {
    await store().setJSON("db", { start: today(), secret: randomBytes(32).toString("hex"), employees: seed, log: [] }, { onlyIfNew: true });
    r = await store().getWithMetadata("db", { type: "json" });
  }
  return r;
}
export async function change(fn) {
  for (let i = 0; i < 5; i++) {
    const { data, etag } = await load();
    fn(data);
    const w = await store().setJSON("db", data, { onlyIfMatch: etag });
    if (w.modified) return data;
  }
  throw new Error("Someone else saved at the same time. Please try again.");
}

// auto=true: only people who became due on/after go-live (or were added later). The older backlog is sent manually.
export async function remind(auto, by) {
  const { data } = await load();
  const list = data.employees.filter((e) => eligible(e) && (!auto || (e.reminded !== due(e) && (due(e) >= data.start || e.added))));
  if (!list.length) return 0;
  if (!process.env.GMAIL_APP_PASSWORD) throw new Error("GMAIL_APP_PASSWORD is not set in Netlify.");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const rows = list.map((e) => `<tr><td>${esc(e.name)}</td><td>${e.doj}</td><td>$${e.rate.toFixed(2)}</td><td>${e.inc || "None yet"}</td><td>${due(e)}</td><td>${esc(e.jp)}</td></tr>`).join("");
  await nodemailer.createTransport({ service: "gmail", auth: { user: FROM, pass: process.env.GMAIL_APP_PASSWORD } }).sendMail({
    from: `Telenor Service Centre <${FROM}>`, to: TO,
    subject: `Pay rate review due: ${list.length} employee${list.length > 1 ? "s" : ""} (${today()})`,
    html: `<p>These employees are eligible for a pay rate increase review:</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Name</th><th>Joined</th><th>Rate</th><th>Last increase</th><th>Eligible since</th><th>JP suggestion</th></tr>${rows}</table>`,
  });
  const sent = new Map(list.map((e) => [e.id, due(e)]));
  await change((db) => {
    for (const e of db.employees) if (sent.has(e.id)) {
      e.reminded = sent.get(e.id);
      e.history.push({ at: today(), by, text: `Reminder email sent (eligible since ${e.reminded})` });
    }
    db.log.unshift({ at: today(), by, count: list.length });
    db.log.length = Math.min(db.log.length, 100);
  });
  return list.length;
}
