import "dotenv/config";
import { createApp } from "./app.js";
import { expireStaleOrders } from "./lib/expire.js";

const app = createApp();
const port = Number(process.env.PORT ?? 4000);

const expireMs = Number(process.env.EXPIRE_POLL_INTERVAL_MS ?? "30000");
const timer = setInterval(() => {
  expireStaleOrders().catch((err) => console.error("expireStaleOrders", err));
}, expireMs);
if (typeof timer.unref === "function") timer.unref();

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
  console.log(`Order expiry poll every ${expireMs}ms`);
});
