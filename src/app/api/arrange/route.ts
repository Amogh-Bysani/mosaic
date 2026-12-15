import { NextResponse } from "next/server";
import OpenAI from "openai";
import { proposalSchema, validateProposal } from "@/lib/layouts";
import { deterministicProposal } from "@/lib/copilot";
import { z } from "zod";
import { clientKey, createRateLimiter, readJsonBody } from "@/lib/rateLimit";

const finite = z.number();
const limiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const inputSchema = z.object({
  instruction: z.string().min(2).max(600),
  scenario: z.enum(["business", "engineering"]),
  mode: z.enum(["personal", "shared"]).default("personal"),
  permissions: z.object({ isHost: z.boolean() }).default({ isHost: false }),
  tiles: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        ownerName: z.string().max(80),
        applicationLabel: z.string().max(80),
        contentType: z.string().max(40),
        x: finite,
        y: finite,
        width: finite,
        height: finite,
      }),
    )
    .min(1)
    .max(4),
});
export async function POST(req: Request) {
  const limited = limiter(clientKey(req));
  if (!limited.ok)
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  const parsed = inputSchema.safeParse(await readJsonBody(req));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { instruction, scenario, mode, permissions, tiles } = parsed.data;
  const activeTiles = tiles.map((t) => ({
    ...t,
    source: "sample",
    zIndex: 1,
    minimized: false,
    priority: "secondary",
  })) as never;
  const fallback = deterministicProposal(instruction, scenario, activeTiles);
  if (!process.env.OPENAI_API_KEY) return NextResponse.json(fallback);
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-5.6",
      input: [
        {
          role: "system",
          content:
            "You are Mosaic Copilot. Translate a meeting-layout request into a safe, reviewable workspace proposal. Use every tile exactly once, keep rectangles in bounds with width and height at least 0.16, avoid severe overlap, cap actions at eight, and never claim to inspect screen pixels. Only reference supplied tile IDs.",
        },
        {
          role: "user",
          content: JSON.stringify({
            instruction,
            mode,
            permissions: { canPublishShared: permissions.isHost },
            tiles,
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "workspace_proposal",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: [
              "layoutTitle",
              "summary",
              "rationale",
              "affectedSources",
              "actions",
              "focusOrder",
              "decisionPrompts",
              "tiles",
            ],
            properties: {
              layoutTitle: { type: "string" },
              summary: { type: "string" },
              rationale: { type: "string" },
              affectedSources: { type: "array", items: { type: "string" } },
              actions: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "description"],
                  properties: {
                    type: {
                      type: "string",
                      enum: ["arrange", "focus", "minimize", "restore", "switch-scenario"],
                    },
                    tileId: { type: "string" },
                    description: { type: "string" },
                  },
                },
              },
              focusOrder: { type: "array", items: { type: "string" } },
              decisionPrompts: { type: "array", items: { type: "string" } },
              tiles: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "id",
                    "x",
                    "y",
                    "width",
                    "height",
                    "zIndex",
                    "priority",
                    "minimized",
                    "reason",
                  ],
                  properties: {
                    id: { type: "string" },
                    x: { type: "number" },
                    y: { type: "number" },
                    width: { type: "number" },
                    height: { type: "number" },
                    zIndex: { type: "integer" },
                    priority: { type: "string", enum: ["primary", "secondary", "context"] },
                    minimized: { type: "boolean" },
                    reason: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    });
    const data = {
      ...proposalSchema.parse(JSON.parse(response.output_text)),
      source: "gpt" as const,
    };
    return NextResponse.json(
      validateProposal(
        data,
        tiles.map((t) => t.id),
      )
        ? data
        : fallback,
    );
  } catch {
    return NextResponse.json(fallback);
  }
}
