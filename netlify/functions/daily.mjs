import { remind } from "../lib/core.mjs";
export default async () => { console.log("Reminders sent for", await remind(true, "Automatic")); };
export const config = { schedule: "0 14 * * *" };
