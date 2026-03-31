import { getPrismaEventCancellationDbColumn } from "./prismaClientGuard.js";
import express from "express";
import cors from "cors";
import { ZodError } from "zod";
import { eventsRouter } from "./routes/events.js";
import { ordersRouter } from "./routes/orders.js";

export function createApp() {
  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json());

  app.get("/health", (_req, res) =>
    res.json({
      ok: true,
      prisma: { eventCancellationDbColumn: getPrismaEventCancellationDbColumn() },
    })
  );

  app.use("/api/events", eventsRouter);
  app.use("/api/orders", ordersRouter);

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof ZodError) {
        res.status(400).json({ error: "Validation failed", details: err.flatten() });
        return;
      }
      const message = err instanceof Error ? err.message : "Server error";
      const clientish =
        /not found|invalid|not enough|must have|expired|closed|minimum order|usage limit|Unknown ticket|not editable|not paid|not active|belong|tier restrictions/i.test(
          message
        );
      console.error(err);
      res.status(clientish ? 400 : 500).json({ error: message });
    }
  );

  return app;
}
