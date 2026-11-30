import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = `file:${process.env.TMPDIR ?? "/tmp"}/fern-gre-${process.pid}-${Date.now()}.db`;
  delete process.env.TURSO_AUTH_TOKEN;
});

vi.mock("@/lib/auth", () => ({
  isOwnerSignedIn: vi.fn().mockResolvedValue(true),
  sameOriginRequest: vi.fn().mockReturnValue(true),
}));

import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, enableForeignKeys } from "@/db/client";
import { GET as agentList, POST as upload } from "@/app/api/agent/gre/questions/route";
import { GET as ownerList } from "@/app/api/gre/questions/route";
import { GET as getQuestion } from "@/app/api/gre/questions/[id]/route";
import { POST as answer } from "@/app/api/gre/questions/[id]/answers/route";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { buildAgentSpec, renderAgentSpecMarkdown } from "@/lib/agent-spec";
import { createGreQuestion, getGreQuestion, getGreStats } from "@/lib/gre";
import { GRE_MAX_BODY_BYTES, greQuestionSchema, type GreQuestionInput } from "@/lib/gre-validation";

const BASE = "http://localhost:3000";
const KEY = "gre-test-assistant-key";
const se: GreQuestionInput = {
  type: "se",
  passage: "The instructions were {{1}}; even new participants understood them immediately.",
  options: [[
    { id: "A", text: "clear" }, { id: "B", text: "cryptic" },
    { id: "C", text: "irrelevant" }, { id: "D", text: "lucid" },
    { id: "E", text: "incomplete" }, { id: "F", text: "verbose" },
  ]],
  correct_answers: [["A", "D"]],
  explanation: "Immediate understanding indicates clarity. Clear and lucid produce equivalent meanings; the other choices do not express that clue.",
};

function tc(blanks: number): GreQuestionInput {
  const options = Array.from({ length: blanks }, (_, blank) =>
    Array.from({ length: blanks === 1 ? 5 : 3 }, (_, i) => ({
      id: String.fromCharCode(65 + blank * 3 + i),
      text: `Choice ${blank + 1}-${i + 1}`,
    })),
  );
  return {
    type: "tc",
    passage: Array.from({ length: blanks }, (_, i) => `A contextual clause for {{${i + 1}}}`).join("; ") + ".",
    options,
    correct_answers: options.map((group) => [group[0].id]),
    explanation: "Each first option follows its clause's contextual clue.",
  };
}

function request(path: string, body?: unknown, authorized = false) {
  return new Request(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      ...(authorized ? { Authorization: `Bearer ${KEY}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (questions: unknown[]) => upload(request("/api/agent/gre/questions", { questions }, true));
const submit = (id: string, answers: string[][]) => answer(request(`/api/gre/questions/${id}/answers`, { answers }), ctx(id));

describe("GRE question contract", () => {
  it("accepts exam-shaped SE and all three TC formats", () => {
    expect(greQuestionSchema.safeParse(se).success).toBe(true);
    for (const blanks of [1, 2, 3]) expect(greQuestionSchema.safeParse(tc(blanks)).success).toBe(true);
    const spec = buildAgentSpec();
    for (const question of spec.gre_practice.example.questions) {
      expect(greQuestionSchema.safeParse(question).success).toBe(true);
    }
    expect(renderAgentSpecMarkdown(spec)).toContain("POST /api/agent/gre/questions");
  });

  it.each([
    ["missing blank", { ...se, passage: "No marker." }],
    ["duplicate blank", { ...se, passage: "{{1}} and {{1}}" }],
    ["out-of-order blanks", { ...tc(2), passage: "{{2}} then {{1}}" }],
    ["unknown marker", { ...se, passage: "This {{4}}." }],
    ["extra braces", { ...se, passage: "This {{1}} {answer}." }],
    ["five SE options", { ...se, options: [se.options[0].slice(0, 5)] }],
    ["two-blank SE", { ...tc(2), type: "se" }],
    ["three options in single TC", { ...tc(1), options: [tc(1).options[0].slice(0, 3)] }],
    ["five options in multi TC", { ...tc(2), options: [tc(1).options[0], tc(2).options[1]] }],
    ["one SE answer", { ...se, correct_answers: [["A"]] }],
    ["repeated SE answer", { ...se, correct_answers: [["A", "A"]] }],
    ["answer outside options", { ...se, correct_answers: [["A", "I"]] }],
    ["answers in wrong groups", { ...tc(2), correct_answers: [["D"], ["A"]] }],
    ["missing answer group", { ...tc(2), correct_answers: [["A"]] }],
    ["blank explanation", { ...se, explanation: " " }],
    ["duplicate text", { ...se, options: [[...se.options[0].slice(0, 5), { id: "F", text: " CLEAR " }]] }],
    ["reused ID", { ...tc(2), options: [tc(2).options[0], tc(2).options[0]] }],
    ["unknown field", { ...se, correct: true }],
  ])("rejects %s", (_label, question) => {
    expect(greQuestionSchema.safeParse(question).success).toBe(false);
  });
});

describe("GRE import and play routes", () => {
  beforeAll(async () => {
    await enableForeignKeys();
    await migrate(db, { migrationsFolder: "./drizzle" });
  });
  beforeEach(async () => {
    await client.execute("DELETE FROM gre_attempts");
    await client.execute("DELETE FROM gre_questions");
    await client.execute("DELETE FROM api_rate_limits");
    process.env.ASSISTANT_API_KEY = KEY;
    vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
    vi.mocked(sameOriginRequest).mockReturnValue(true);
  });
  afterAll(() => {
    client.close();
    rmSync(process.env.TURSO_DATABASE_URL!.slice("file:".length), { force: true });
  });

  it("requires agent auth for bank management and owner auth/origin for play", async () => {
    expect((await upload(request("/api/agent/gre/questions", { questions: [se] }))).status).toBe(401);
    expect((await agentList(request("/api/agent/gre/questions"))).status).toBe(401);
    vi.mocked(isOwnerSignedIn).mockResolvedValue(false);
    const id = randomUUID();
    expect((await ownerList(request("/api/gre/questions", undefined, true))).status).toBe(401);
    expect((await getQuestion(request(`/api/gre/questions/${id}`), ctx(id))).status).toBe(401);
    expect((await submit(id, [["A", "D"]])).status).toBe(401);
    vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
    vi.mocked(sameOriginRequest).mockReturnValue(false);
    expect((await submit(id, [["A", "D"]])).status).toBe(403);
  });

  it("independently imports entries, detects retries and never overwrites explanations", async () => {
    const response = await post([se, { ...se, explanation: "" }, tc(2)]);
    expect(response.status).toBe(200);
    const { results } = await response.json();
    expect(results.map((r: { status: string }) => r.status)).toEqual(["created", "invalid", "created"]);
    const retry = await (await post([{ ...se, options: [[...se.options[0]].reverse()], explanation: "Changed explanation." }])).json();
    expect(retry.results[0]).toMatchObject({ status: "duplicate", id: results[0].id });
    const listed = await (await agentList(request("/api/agent/gre/questions?type=se&limit=1&offset=0", undefined, true))).json();
    expect(listed.total).toBe(1);
    expect(listed.questions[0].explanation).toBe(se.explanation);
    expect(listed.questions[0].correct_answers).toEqual(se.correct_answers);
    expect((await agentList(request("/api/agent/gre/questions?limit=1.5", undefined, true))).status).toBe(400);
    expect((await ownerList(request("/api/gre/questions?type=invalid"))).status).toBe(400);
  });

  it("hides solutions before solving and always redacts bank listings", async () => {
    const { id } = await createGreQuestion(se);
    const read = await getQuestion(request(`/api/gre/questions/${id}`), ctx(id));
    const before = await read.json();
    expect(before.result).toBeNull();
    expect(JSON.stringify(before)).not.toContain("correct_answers");
    expect(JSON.stringify(before)).not.toContain(se.explanation);
    expect((await submit(id, [["D", "A"]])).status).toBe(200);
    const after = await (await getQuestion(request(`/api/gre/questions/${id}`), ctx(id))).json();
    expect(after.result).toMatchObject({ correct: true, explanation: se.explanation, correct_answers: [["A", "D"]] });
    const bank = await (await ownerList(request("/api/gre/questions"))).json();
    expect(bank.questions[0].solved).toBe(true);
    expect(JSON.stringify(bank)).not.toContain("correct_answers");
    expect(JSON.stringify(bank)).not.toContain("explanation");
  });

  it("requires two different SE choices and gives no credit for one correct choice", async () => {
    const { id } = await createGreQuestion(se);
    for (const invalid of [[["A"]], [["A", "A"]], [["A", "I"]], [["A"], ["D"]]]) {
      expect((await submit(id, invalid)).status).toBe(400);
    }
    expect((await getGreQuestion(id))?.result).toBeNull();
    const solved = await (await submit(id, [["A", "B"]])).json();
    expect(solved.result.correct).toBe(false);
    expect(solved.result.correct_answers).toEqual([["A", "D"]]);
  });

  it.each([1, 2, 3])("grades %i-blank TC all-or-nothing with blank-specific IDs", async (blanks) => {
    const question = tc(blanks);
    const { id } = await createGreQuestion(question);
    if (blanks > 1) {
      expect((await submit(id, question.correct_answers.slice(0, -1))).status).toBe(400);
      expect((await submit(id, [...question.correct_answers].reverse())).status).toBe(400);
    }
    const wrong = question.correct_answers.map((group) => [...group]);
    wrong[blanks - 1] = [question.options[blanks - 1][1].id];
    expect((await (await submit(id, wrong)).json()).result.correct).toBe(false);
    const rightId = (await createGreQuestion({ ...question, passage: `Another context. ${question.passage}` })).id;
    expect((await (await submit(rightId, question.correct_answers)).json()).result.correct).toBe(true);
  });

  it("replays identical submissions, rejects conflicts, and persists only one attempt under concurrency", async () => {
    const { id } = await createGreQuestion(se);
    const responses = await Promise.all([submit(id, [["A", "D"]]), submit(id, [["D", "A"]])]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect((await responses[0].json()).result).toEqual((await responses[1].json()).result);
    expect((await submit(id, [["B", "C"]])).status).toBe(409);
    const attempts = await client.execute("SELECT COUNT(*) AS n FROM gre_attempts");
    expect(Number(attempts.rows[0].n)).toBe(1);
    expect(await getGreStats()).toEqual([{ type: "se", total: 1, solved: 1, correct: 1 }]);
  });

  it("handles two conflicting tabs atomically", async () => {
    const { id } = await createGreQuestion(se);
    const responses = await Promise.all([submit(id, [["A", "D"]]), submit(id, [["B", "C"]])]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("returns another unanswered question of the same type and retains solved feedback", async () => {
    const first = await createGreQuestion(se);
    const second = await createGreQuestion({ ...se, passage: `A second context: ${se.passage}` });
    await createGreQuestion(tc(1));
    const view = await (await submit(first.id, [["A", "D"]])).json();
    expect(view.nextId).toBe(second.id);
    await submit(second.id, [["A", "D"]]);
    expect((await getGreQuestion(second.id))?.nextId).toBeNull();
    expect((await getGreQuestion(first.id))?.result?.explanation).toBe(se.explanation);
  });

  it("rejects malformed, oversized and empty imports and unknown questions", async () => {
    expect((await post([])).status).toBe(400);
    expect((await post(Array(51).fill(se))).status).toBe(400);
    const malformed = new Request(`${BASE}/api/agent/gre/questions`, { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: "{" });
    expect((await upload(malformed)).status).toBe(400);
    const oversized = new Request(`${BASE}/api/agent/gre/questions`, { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: " ".repeat(GRE_MAX_BODY_BYTES + 1) });
    expect((await upload(oversized)).status).toBe(413);
    expect((await getQuestion(request("/api/gre/questions/nope"), ctx("nope"))).status).toBe(404);
    expect((await submit(randomUUID(), [["A", "D"]])).status).toBe(404);
  });

  it("applies the existing shared import rate limit", async () => {
    await post([se]);
    await client.execute("UPDATE api_rate_limits SET request_count = 60");
    const limited = await post([tc(1)]);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).not.toBeNull();
  });
});
