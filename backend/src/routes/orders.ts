import { Router } from "express";
import { z } from "zod";
import {
  applyPromoToOrder,
  cancelTicket,
  createOrder,
  getOrder,
  payOrder,
  updateAttendees,
  validatePromoPreview,
} from "../services/orderService.js";

export const ordersRouter = Router();

const createBody = z.object({
  userId: z.string().min(1),
  eventId: z.string().uuid(),
  lines: z
    .array(
      z.object({
        tierId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1),
});

ordersRouter.post("/", async (req, res, next) => {
  try {
    const body = createBody.parse(req.body);
    const order = await createOrder(body);
    res.status(201).json({ order: serializeOrder(order) });
  } catch (e) {
    next(e);
  }
});

const previewBody = z.object({
  eventId: z.string().uuid(),
  code: z.string().min(1),
  lines: z.array(
    z.object({
      tierId: z.string().uuid(),
      quantity: z.number().int().min(1).max(50),
    })
  ),
});

ordersRouter.post("/promo-preview", async (req, res, next) => {
  try {
    const body = previewBody.parse(req.body);
    const result = await validatePromoPreview(body);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

ordersRouter.get("/:id", async (req, res, next) => {
  try {
    const userId = (req.query.userId as string) || undefined;
    const order = await getOrder(req.params.id, userId);
    if (!order) {
      res.status(404).json({ error: "Not found." });
      return;
    }
    res.json({ order: serializeOrder(order) });
  } catch (e) {
    next(e);
  }
});

const promoBody = z.object({ code: z.string().min(1) });

ordersRouter.post("/:id/promo", async (req, res, next) => {
  try {
    const body = promoBody.parse(req.body);
    const order = await applyPromoToOrder(req.params.id, body.code);
    res.json({ order: serializeOrder(order) });
  } catch (e) {
    next(e);
  }
});

const attendeesBody = z.object({
  attendees: z.array(
    z.object({
      ticketId: z.string().uuid(),
      name: z.string().min(1),
      email: z.string().email(),
    })
  ),
});

ordersRouter.patch("/:id/attendees", async (req, res, next) => {
  try {
    const body = attendeesBody.parse(req.body);
    const order = await updateAttendees(req.params.id, body.attendees);
    res.json({ order: serializeOrder(order) });
  } catch (e) {
    next(e);
  }
});

ordersRouter.post("/:id/pay", async (req, res, next) => {
  try {
    const order = await payOrder(req.params.id);
    res.json({ order: serializeOrder(order) });
  } catch (e) {
    next(e);
  }
});

ordersRouter.post("/:id/tickets/:ticketId/cancel", async (req, res, next) => {
  try {
    const userId = (req.query.userId as string) || "";
    if (!userId) {
      res.status(400).json({ error: "userId query required." });
      return;
    }
    const ticket = await cancelTicket(
      req.params.id,
      req.params.ticketId,
      userId
    );
    res.json({ ticket });
  } catch (e) {
    next(e);
  }
});

function serializeOrder(order: {
  gstPaise: number;
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  totalPaise: number;
  event: { gstRate: { toString(): string } };
  tickets: Array<{ refundPaise?: number | null }>;
  [key: string]: unknown;
}) {
  const totalRefundedPaise = order.tickets.reduce(
    (s, tk) => s + (tk.refundPaise ?? 0),
    0
  );
  const netRetainedPaise = order.totalPaise - totalRefundedPaise;
  return {
    ...order,
    totalRefundedPaise,
    netRetainedPaise,
    event: {
      ...order.event,
      gstRate: order.event.gstRate.toString(),
    },
  };
}
