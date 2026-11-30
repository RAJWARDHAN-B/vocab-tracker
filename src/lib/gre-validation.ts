import { z } from "zod";

export const GRE_TYPES = ["se", "tc"] as const;
export type GreType = (typeof GRE_TYPES)[number];
export const GRE_LABELS = { se: "Sentence Equivalence", tc: "Text Completion" };
export const GRE_MAX_BODY_BYTES = 256 * 1024;
export const GRE_BATCH_SIZE = 50;

const optionSchema = z.object({
  id: z.string().regex(/^[A-I]$/),
  text: z.string().trim().min(1).max(300),
}).strict();

export const greQuestionSchema = z.object({
  type: z.enum(GRE_TYPES),
  passage: z.string().trim().min(1).max(4000),
  options: z.array(z.array(optionSchema).min(3).max(6)).min(1).max(3),
  correct_answers: z.array(z.array(z.string().regex(/^[A-I]$/)).min(1).max(2)).min(1).max(3),
  explanation: z.string().trim().min(1).max(8000),
}).strict().superRefine((question, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  const blanks = question.options.length;
  if (question.type === "se" && blanks !== 1) fail("SE requires exactly one blank.");
  const expectedTokens = Array.from({ length: blanks }, (_, i) => `{{${i + 1}}}`);
  const tokens = question.passage.match(/\{\{[^{}]*\}\}/g) ?? [];
  if (
    JSON.stringify(tokens) !== JSON.stringify(expectedTokens) ||
    question.passage.replace(/\{\{[1-3]\}\}/g, "").match(/[{}]/)
  ) fail("Use each numbered blank exactly once, in order: {{1}}, {{2}}, {{3}}.");
  if (question.correct_answers.length !== blanks) fail("Provide answers for every blank.");
  const allIds = question.options.flat().map((option) => option.id);
  if (new Set(allIds).size !== allIds.length) fail("Option IDs must be unique across the question.");
  question.options.forEach((options, i) => {
    const expected = question.type === "se" ? 6 : blanks === 1 ? 5 : 3;
    if (options.length !== expected) fail(`Blank ${i + 1} requires ${expected} options.`);
    const normalized = options.map((o) => o.text.normalize("NFKC").toLowerCase().replace(/\s+/g, " "));
    if (new Set(normalized).size !== normalized.length) fail(`Blank ${i + 1} has duplicate option text.`);
    const answers = question.correct_answers[i] ?? [];
    if (
      answers.length !== (question.type === "se" ? 2 : 1) ||
      new Set(answers).size !== answers.length ||
      answers.some((answer) => !options.some((o) => o.id === answer))
    ) fail(`Blank ${i + 1} needs ${question.type === "se" ? "two distinct correct choices" : "one correct choice"} from its options.`);
  });
});

export type GreQuestionInput = z.infer<typeof greQuestionSchema>;
export type PublicGreQuestion = Omit<GreQuestionInput, "correct_answers" | "explanation"> & {
  id: string;
};
export const greImportSchema = z.object({
  questions: z.array(z.unknown()).min(1).max(GRE_BATCH_SIZE),
}).strict();

export const greAnswerSchema = z.object({
  answers: z.array(z.array(z.string().regex(/^[A-I]$/)).min(1).max(2)).min(1).max(3),
}).strict();

export function canonicalGreAnswers(answers: string[][]) {
  return answers.map((group) => [...group].sort());
}

export function validGreAnswers(question: PublicGreQuestion, answers: string[][]) {
  return answers.length === question.options.length && answers.every((group, i) =>
    group.length === (question.type === "se" ? 2 : 1) &&
    new Set(group).size === group.length &&
    group.every((id) => question.options[i].some((option) => option.id === id)),
  );
}

export function publicGreQuestion(id: string, question: GreQuestionInput): PublicGreQuestion {
  return { id, type: question.type, passage: question.passage, options: question.options };
}

export const greQuestionJsonSchema = z.toJSONSchema(greQuestionSchema);
