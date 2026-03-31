import request from "supertest";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createApp } from "./app.js";

describe("createApp HTTP", () => {
  const app = createApp();
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("positive: GET /health returns 200", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.prisma?.eventCancellationDbColumn).toBe("cancellation_fee_flat_paise");
  });

  it("negative: POST /api/orders rejects empty lines", async () => {
    const res = await request(app)
      .post("/api/orders")
      .send({
        userId: "demo-user",
        eventId: "123e4567-e89b-12d3-a456-426614174000",
        lines: [],
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it("negative: POST /api/orders rejects invalid eventId uuid", async () => {
    const res = await request(app)
      .post("/api/orders")
      .send({
        userId: "demo-user",
        eventId: "not-a-uuid",
        lines: [{ tierId: "123e4567-e89b-12d3-a456-426614174000", quantity: 1 }],
      });
    expect(res.status).toBe(400);
  });
});
