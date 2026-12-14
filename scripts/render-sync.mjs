const url = process.env.PUBLIC_BASE_URL || process.env.APP_URL;
const secret = process.env.CRON_SECRET;
if (!url || !secret) {
  console.error("PUBLIC_BASE_URL and CRON_SECRET are required.");
  process.exit(1);
}
const response = await fetch(`${url.replace(/\/$/, "")}/api/cron/sync`, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
});
const body = await response.text();
console.log(response.status, body);
process.exit(response.ok ? 0 : 1);
