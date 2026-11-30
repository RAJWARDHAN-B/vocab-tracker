import {
  AGENT_READ_RATE_LIMIT_MAX,
  IMPORT_RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/rate-limit";
import { MAX_IMAGE_BYTES } from "@/lib/image-upload";
import { WORD_LIMITS, WORD_TAGS, type WordTag } from "@/lib/validation";
import { greQuestionJsonSchema, type GreQuestionInput } from "@/lib/gre-validation";

export const AGENT_SPEC_VERSION = "1.3.0";
export const AGENT_LIST_DEFAULT_LIMIT = 50;
export const AGENT_LIST_MAX_LIMIT = 100;

export type AgentEndpointSpec = {
  method: "GET" | "POST";
  path: string;
  summary: string;
  rate_limit: {
    bucket: "agent-read" | "import";
    max_requests: number;
    window_seconds: number;
  };
  query_parameters?: Record<string, string>;
  path_parameters?: Record<string, string>;
  request_schema_ref?: string;
  response_summary: string;
  aliases?: string[];
};

export type AgentSpec = {
  name: string;
  version: string;
  description: string;
  base_url: string;
  authentication: {
    type: "bearer";
    header: string;
    required_on_all_endpoints: true;
    notes: string[];
  };
  capabilities: {
    allowed: string[];
    not_allowed: string[];
  };
  endpoints: AgentEndpointSpec[];
  limits: {
    max_body_bytes: number;
    max_image_bytes: number;
    max_batch_size: number;
    word_max_length: number;
    meaning_max_length: number;
    example_max_length: number;
    in_a_sentence_max_length: number;
    list_max_items: number;
    list_item_max_length: number;
    image_url_max_length: number;
    image_caption_max_length: number;
    allowed_tags: readonly WordTag[];
    list_default_limit: number;
    list_max_limit: number;
    import_requests_per_hour: number;
    read_requests_per_hour: number;
    rate_limit_window_seconds: number;
  };
  duplicate_detection: {
    normalization: string;
    behavior: string;
  };
  instructions: {
    workflow: string[];
    field_guidelines: Record<
      | "word"
      | "tag"
      | "meaning"
      | "synonyms"
      | "antonyms"
      | "example"
      | "in_a_sentence"
      | "image_url"
      | "image_caption",
      string
    >;
    strict_rules: string[];
  };
  schemas: {
    $schema: string;
    WordInput: Record<string, unknown>;
    BatchUploadRequest: Record<string, unknown>;
    BatchUploadResponse: Record<string, unknown>;
    WordRecord: Record<string, unknown>;
    GreQuestionInput: Record<string, unknown>;
    GreBatchUploadRequest: Record<string, unknown>;
  };
  gre_practice: { rules: string[]; example: { questions: GreQuestionInput[] } };
  examples: {
    batch_upload_request: Record<string, unknown>;
    batch_upload_response: Record<string, unknown>;
    word_record: Record<string, unknown>;
  };
};

export function resolveBaseUrl(request: Request) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost) {
    const proto = forwardedProto?.split(",")[0]?.trim() || "https";
    return `${proto}://${forwardedHost.split(",")[0].trim()}`;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return "";
  }
}

export function buildAgentSpec(baseUrl = ""): AgentSpec {
  const wordInputSchemaJson = {
    type: "object",
    additionalProperties: false,
    required: ["word", "meaning", "example", "in_a_sentence"],
    properties: {
      word: {
        type: "string",
        minLength: 1,
        maxLength: WORD_LIMITS.wordMaxLength,
        description:
          "Required display spelling (trimmed; non-empty). Used to compute normalized_word for duplicate detection.",
      },
      tag: {
        anyOf: [
          { type: "string", enum: [...WORD_TAGS] },
          { type: "null" },
        ],
        description: `Optional part-of-speech / lexical tag. Must be one of: ${WORD_TAGS.join(", ")}, or null (omit if unknown).`,
      },
      meaning: {
        type: "string",
        minLength: 1,
        maxLength: WORD_LIMITS.meaningMaxLength,
        description: "Required clear definition of the word.",
      },
      synonyms: {
        type: "array",
        maxItems: WORD_LIMITS.listMaxItems,
        default: [],
        items: {
          type: "string",
          minLength: 1,
          maxLength: WORD_LIMITS.listItemMaxLength,
        },
        description:
          "Optional array of non-empty synonym strings. Omit or pass [] when none apply.",
      },
      antonyms: {
        type: "array",
        maxItems: WORD_LIMITS.listMaxItems,
        default: [],
        items: {
          type: "string",
          minLength: 1,
          maxLength: WORD_LIMITS.listItemMaxLength,
        },
        description:
          "Optional array of non-empty antonym strings. Omit or pass [] when none apply.",
      },
      example: {
        type: "string",
        minLength: 1,
        maxLength: WORD_LIMITS.exampleMaxLength,
        description:
          "Required example illustrating usage or nuance, stored independently from in_a_sentence.",
      },
      in_a_sentence: {
        type: "string",
        minLength: 1,
        maxLength: WORD_LIMITS.inASentenceMaxLength,
        description:
          "Required full natural sentence using the word in context, stored independently from example.",
      },
      image_url: {
        type: ["string", "null"],
        format: "uri",
        maxLength: WORD_LIMITS.imageUrlMaxLength,
        description:
          "Optional URL returned by POST /api/agent/images, or another verified direct absolute HTTPS image URL without embedded credentials. Use null if no image is available.",
      },
      image_caption: {
        type: ["string", "null"],
        maxLength: WORD_LIMITS.imageCaptionMaxLength,
        description:
          "Optional brief caption or image attribution. Use null when absent.",
      },
    },
  };

  const batchUploadRequestSchemaJson = {
    type: "object",
    additionalProperties: false,
    required: ["words"],
    properties: {
      words: {
        type: "array",
        minItems: 1,
        maxItems: WORD_LIMITS.maxBatchSize,
        items: { $ref: "#/schemas/WordInput" },
      },
    },
  };

  const batchUploadResponseSchemaJson = {
    type: "object",
    required: ["results"],
    properties: {
      results: {
        type: "array",
        items: {
          oneOf: [
            {
              type: "object",
              required: ["index", "status", "id"],
              properties: {
                index: { type: "integer", minimum: 0 },
                status: { const: "created" },
                id: { type: "string", format: "uuid" },
              },
            },
            {
              type: "object",
              required: ["index", "status", "message"],
              properties: {
                index: { type: "integer", minimum: 0 },
                status: { const: "duplicate" },
                message: { type: "string" },
              },
            },
            {
              type: "object",
              required: ["index", "status", "errors"],
              properties: {
                index: { type: "integer", minimum: 0 },
                status: { const: "invalid" },
                errors: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["field", "message"],
                    properties: {
                      field: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          ],
        },
      },
    },
  };

  const wordRecordSchemaJson = {
    type: "object",
    required: [
      "id",
      "word",
      "normalized_word",
      "tag",
      "meaning",
      "synonyms",
      "antonyms",
      "example",
      "in_a_sentence",
      "image_url",
      "image_caption",
      "next_review_at",
      "review_interval_days",
      "created_at",
      "updated_at",
    ],
    properties: {
      id: { type: "string", format: "uuid" },
      word: { type: "string" },
      normalized_word: { type: "string" },
      tag: {
        anyOf: [
          { type: "string", enum: [...WORD_TAGS] },
          { type: "null" },
        ],
      },
      meaning: { type: "string" },
      synonyms: { type: "array", items: { type: "string" } },
      antonyms: { type: "array", items: { type: "string" } },
      example: { type: "string" },
      in_a_sentence: { type: "string" },
      image_url: { type: ["string", "null"] },
      image_caption: { type: ["string", "null"] },
      next_review_at: { type: "string", format: "date-time" },
      review_interval_days: { type: "integer", minimum: 0 },
      created_at: { type: "string", format: "date-time" },
      updated_at: { type: "string", format: "date-time" },
    },
  };

  return {
    name: "Fern Vocabulary Agent API",
    version: AGENT_SPEC_VERSION,
    description:
      "Authenticated API for an AI assistant to inspect schema/instructions, read or search vocabulary, and upload words and GRE SE/TC practice questions into Fern.",
    base_url: baseUrl,
    authentication: {
      type: "bearer",
      header: "Authorization: Bearer <ASSISTANT_API_KEY>",
      required_on_all_endpoints: true,
      notes: [
        "Send the bearer token on every request over HTTPS.",
        "Never log, echo, or embed the API key in word fields or user-visible text.",
        "Missing or invalid keys return HTTP 401. If ASSISTANT_API_KEY is not configured on the server, endpoints return HTTP 503.",
      ],
    },
    capabilities: {
      allowed: [
        "Inspect API schema, limits, and instructions (GET /api/agent)",
        "List and search existing vocabulary words (GET /api/agent/words)",
        "Look up a single word by UUID or spelling (GET /api/agent/words/{id_or_word})",
        "Upload vocabulary words in batches of 1 to 50 (POST /api/agent/words or POST /api/words)",
        "Upload image files (POST /api/agent/images)",
        "Upload and inspect GRE Sentence Equivalence and Text Completion questions (GET|POST /api/agent/gre/questions)",
      ],
      not_allowed: [
        "Updating or overwriting existing words (owner edits words in the web app)",
        "Deleting words",
        "Recording spaced-repetition reviews or modifying review schedules",
      ],
    },
    endpoints: [
      {
        method: "GET",
        path: "/api/agent",
        summary:
          "Returns this API specification, JSON Schemas, limits, and editorial instructions.",
        rate_limit: {
          bucket: "agent-read",
          max_requests: AGENT_READ_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        query_parameters: {
          format:
            "Optional response format: 'json' (default) or 'markdown' (alias 'md'). You may also request Markdown with header 'Accept: text/markdown'.",
        },
        response_summary:
          "200 OK with structured JSON spec (application/json) or Markdown guide (text/markdown). 400 on unsupported format value.",
      },
      {
        method: "GET",
        path: "/api/agent/words",
        summary:
          "Lists saved words in reverse chronological order with optional substring search and pagination.",
        rate_limit: {
          bucket: "agent-read",
          max_requests: AGENT_READ_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        query_parameters: {
          q: "Optional search string matched against word and normalized_word (truncated to 100 chars).",
          tag: `Optional exact tag filter. Must be one of: ${WORD_TAGS.join(", ")}.`,
          limit: `Optional integer between 1 and ${AGENT_LIST_MAX_LIMIT} (default ${AGENT_LIST_DEFAULT_LIMIT}).`,
          offset: "Optional non-negative integer offset (default 0).",
        },
        response_summary:
          "200 OK with { words: WordRecord[], total: number, limit: number, offset: number }. 400 on invalid tag or pagination parameters.",
      },
      {
        method: "POST",
        path: "/api/agent/words",
        summary:
          "Uploads a batch of 1 to 50 vocabulary entries. Each entry is validated and saved independently.",
        rate_limit: {
          bucket: "import",
          max_requests: IMPORT_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        request_schema_ref: "#/schemas/BatchUploadRequest",
        response_summary:
          "200 OK with { results: [...] } reporting created, duplicate, or invalid per input index. 400 on malformed JSON or invalid top-level payload; 413 if body exceeds 256 KiB; 429 if rate-limited.",
        aliases: ["POST /api/words"],
      },
      {
        method: "POST",
        path: "/api/agent/images",
        summary:
          "Uploads one JPEG, PNG, or WebP image to public Supabase Storage. Send the raw image bytes as the request body with the matching Content-Type.",
        rate_limit: {
          bucket: "import",
          max_requests: IMPORT_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        response_summary:
          "201 Created with { image_url: string }. 400 for invalid image data, 413 above 4 MiB, 415 for an unsupported Content-Type, 429 if rate-limited, 503 if storage is not configured, or 502 if storage fails.",
      },
      {
        method: "POST",
        path: "/api/agent/gre/questions",
        summary: "Uploads 1 to 50 original GRE-format SE/TC questions with options, answer keys and explanations. Each entry is validated independently.",
        rate_limit: {
          bucket: "import",
          max_requests: IMPORT_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        request_schema_ref: "#/schemas/GreBatchUploadRequest",
        response_summary: "200 { results: [{ index, status: 'created'|'duplicate'|'invalid', id?, errors? }] }. Duplicate content returns its existing ID without overwriting. 400 invalid envelope/JSON, 413 above 256 KiB, 429 rate limit. See gre_practice for cross-field rules.",
      },
      {
        method: "GET",
        path: "/api/agent/gre/questions",
        summary: "Lists uploaded GRE questions including answer keys and explanations for the authenticated agent.",
        rate_limit: {
          bucket: "agent-read",
          max_requests: AGENT_READ_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        query_parameters: {
          type: "Optional 'se' or 'tc'.",
          limit: "Integer 1–100, default 20.",
          offset: "Non-negative integer, default 0.",
        },
        response_summary: "200 { questions, total, limit, offset }; unanswered first, then newest first. 400 invalid filters/pagination. Owner-facing /api/gre routes hide solutions until solved.",
      },
      {
        method: "GET",
        path: "/api/agent/words/{id_or_word}",
        summary:
          "Fetches a single saved word by its UUID or by its spelling (URL-encoded if needed).",
        rate_limit: {
          bucket: "agent-read",
          max_requests: AGENT_READ_RATE_LIMIT_MAX,
          window_seconds: RATE_LIMIT_WINDOW_SECONDS,
        },
        path_parameters: {
          id_or_word:
            "A word UUID or spelling. Exact UUID match is checked first; otherwise the value is normalized (trim, Unicode NFKC, lowercase) and matched against normalized_word.",
        },
        response_summary:
          "200 OK with { word: WordRecord }, or 404 Not Found if no matching word exists.",
      },
    ],
    limits: {
      max_body_bytes: WORD_LIMITS.maxBodyBytes,
      max_image_bytes: MAX_IMAGE_BYTES,
      max_batch_size: WORD_LIMITS.maxBatchSize,
      word_max_length: WORD_LIMITS.wordMaxLength,
      meaning_max_length: WORD_LIMITS.meaningMaxLength,
      example_max_length: WORD_LIMITS.exampleMaxLength,
      in_a_sentence_max_length: WORD_LIMITS.inASentenceMaxLength,
      list_max_items: WORD_LIMITS.listMaxItems,
      list_item_max_length: WORD_LIMITS.listItemMaxLength,
      image_url_max_length: WORD_LIMITS.imageUrlMaxLength,
      image_caption_max_length: WORD_LIMITS.imageCaptionMaxLength,
      allowed_tags: WORD_TAGS,
      list_default_limit: AGENT_LIST_DEFAULT_LIMIT,
      list_max_limit: AGENT_LIST_MAX_LIMIT,
      import_requests_per_hour: IMPORT_RATE_LIMIT_MAX,
      read_requests_per_hour: AGENT_READ_RATE_LIMIT_MAX,
      rate_limit_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
    },
    duplicate_detection: {
      normalization:
        "trim() -> Unicode NFKC normalization -> toLowerCase()",
      behavior:
        "Uniqueness is enforced on normalized_word at the database level. Retrying or submitting an existing word returns { status: 'duplicate' } and never overwrites the existing entry.",
    },
    instructions: {
      workflow: [
        "1. Read GET /api/agent (JSON or ?format=markdown) when starting a session to confirm current fields, limits, and rules.",
        "2. Before uploading, optionally check whether a word already exists using GET /api/agent/words/{word} or GET /api/agent/words?q={term}.",
        "3. If an image file is available, POST its raw bytes to /api/agent/images with its image Content-Type and bearer token; use the returned image_url for that word.",
        "4. Prepare a JSON object { \"words\": [...] } with 1 to 50 entries following the WordInput schema and editorial guidelines below.",
        "5. POST the batch to /api/agent/words (or /api/words) with Content-Type: application/json and Authorization: Bearer <ASSISTANT_API_KEY>.",
        "6. Inspect every item in response.results: 'created' entries are saved and immediately due for review; 'duplicate' entries already exist and need no retry; fix field errors on any 'invalid' entries and re-submit only those.",
      ],
      field_guidelines: {
        word:
          "Use the canonical base form (lemma) in natural casing (e.g., 'ephemeral', 'ubiquitous'). Trim surrounding whitespace and omit pronunciation guides or trailing punctuation.",
        tag: `Optional single part-of-speech / lexical tag matching the sense in 'meaning'. Allowed lowercase values only: ${WORD_TAGS.join(", ")}. Pass null or omit if none applies.`,
        meaning:
          "Write a clear, concise 1-2 sentence definition in plain English capturing the primary sense the learner should retain. Avoid circular definitions that repeat the target word.",
        synonyms:
          "Provide 2-5 close, natural synonyms matching the part of speech of the meaning. Omit or send [] when no clean synonyms exist; avoid loose or tangential associations.",
        antonyms:
          "Provide 1-4 direct opposites matching the part of speech. Omit or send [] when the word has no natural antonym (for example, concrete nouns).",
        example:
          "DISTINCT FROM in_a_sentence. Provide a short, memorable usage phrase, collocation, or concrete real-world scenario that anchors the word's nuance (e.g., 'An ephemeral social-media trend that fades within a week.').",
        in_a_sentence:
          "DISTINCT FROM example. Write one complete, natural, self-contained sentence using the word in vivid context so the reader can infer its meaning from context clues. Never duplicate the text of example or leave either field empty.",
        image_url:
          "Optional URL returned by POST /api/agent/images, or an existing direct absolute HTTPS image URL. Pass null when no image is available.",
        image_caption:
          "Optional short caption or attribution (e.g., 'Morning mist over a valley — photo via Unsplash'). Pass null when image_url is null or no caption is needed; do not invent attributions.",
      },
      strict_rules: [
        "Both 'example' and 'in_a_sentence' are required and preserved independently; never merge, omit, or copy one into the other.",
        "Schemas are strict (additionalProperties: false): do not include unknown or extra keys on the top-level payload or on any word object.",
        "Do not send empty strings for optional image fields — pass null or omit the key.",
        "Split large imports into batches of at most 50 words and keep each HTTP body under 256 KiB.",
        "Image uploads are public and limited to 4 MiB each. Upload only images you have permission to publish. An uploaded file remains in storage even if its word is not saved.",
        "Respect HTTP 429 responses and wait for the number of seconds in the Retry-After header before retrying.",
      ],
    },
    schemas: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      WordInput: wordInputSchemaJson,
      BatchUploadRequest: batchUploadRequestSchemaJson,
      BatchUploadResponse: batchUploadResponseSchemaJson,
      WordRecord: wordRecordSchemaJson,
      GreQuestionInput: greQuestionJsonSchema,
      GreBatchUploadRequest: {
        type: "object",
        additionalProperties: false,
        required: ["questions"],
        properties: { questions: { type: "array", minItems: 1, maxItems: 50, items: { $ref: "#/schemas/GreQuestionInput" } } },
      },
    },
    gre_practice: {
      rules: [
        "Create original GRE-style practice material or use material you have permission to publish; do not copy proprietary exam questions. This is independent practice, not an official ETS test.",
        "POST { questions: [...] }. Required per entry: type ('se'|'tc'), passage, options (array of choice arrays, one per blank), correct_answers (array of ID arrays), explanation.",
        "In passage, use each blank token once in order: {{1}}, then {{2}}, then {{3}}. No other braces. Passage max 4000 chars; option text max 300; explanation max 8000, nonempty plain text.",
        "SE: a single sentence with exactly one blank, six distinct options, exactly two different correct IDs. Both choices must complete the sentence with equivalent meaning, not merely be synonyms in isolation.",
        "TC: a passage of one to five sentences with one to three blanks; five choices for one blank, otherwise three choices per blank. Exactly one correct ID for each blank; no partial credit.",
        "Option IDs are single uppercase letters A–I, unique across the entire question. Use A–F for SE, A–E for single-blank TC, A–C/D–F/G–I for multi-blank TC. Choice texts must be distinct within each blank.",
        "correct_answers follows blank order and may only reference IDs from that blank's options. SE example: [[\"A\",\"D\"]]; two-blank TC: [[\"B\"],[\"F\"]].",
        "Explain the contextual clues, why each correct choice fits, and why plausible distractors fail. Do not put answer spoilers in passage or options.",
        "Uploads share the word-import limit (60 requests/hour) and 256 KiB body limit. Inspect every result; invalid entries are not saved.",
        "Duplicate detection uses normalized type/passage/option text, ignoring option order/IDs and answer/explanation changes. Retrying never overwrites an existing question.",
        "Owner submits once; identical retries return saved feedback, conflicting answers return 409. Correct answers and explanations are revealed only after submission on owner-facing routes. Agent reads intentionally include solutions; never expose the bearer key to the browser.",
      ],
      example: {
        questions: [
          {
            type: "se",
            passage: "Although her colleagues relied on elaborate jargon, the scientist's account was {{1}}, making a difficult idea easy for newcomers to grasp.",
            options: [[
              { id: "A", text: "lucid" }, { id: "B", text: "evasive" },
              { id: "C", text: "convoluted" }, { id: "D", text: "clear" },
              { id: "E", text: "speculative" }, { id: "F", text: "fragmentary" },
            ]],
            correct_answers: [["A", "D"]],
            explanation: "The contrast with elaborate jargon and the phrase 'easy for newcomers to grasp' require clarity. Lucid and clear both produce that meaning. Evasive avoids the issue; convoluted and fragmentary hinder understanding; speculative concerns uncertainty rather than clarity.",
          },
          {
            type: "tc",
            passage: "The report's confident tone initially inspired {{1}}, but its unsupported conclusions soon prompted {{2}}.",
            options: [
              [{ id: "A", text: "trust" }, { id: "B", text: "apathy" }, { id: "C", text: "alarm" }],
              [{ id: "D", text: "admiration" }, { id: "E", text: "skepticism" }, { id: "F", text: "certainty" }],
            ],
            correct_answers: [["A"], ["E"]],
            explanation: "The confident tone initially encourages trust. 'But' signals a reversal: conclusions without support prompt skepticism, not admiration or certainty. Apathy and alarm do not supply the positive starting point needed by the contrast.",
          },
        ],
      },
    },
    examples: {
      batch_upload_request: {
        words: [
          {
            word: "ephemeral",
            tag: "adjective",
            meaning: "Lasting for a very short time; quickly passing away.",
            synonyms: ["fleeting", "transient", "brief"],
            antonyms: ["enduring", "lasting", "permanent"],
            example: "An ephemeral summer storm or viral trend.",
            in_a_sentence:
              "The rainbow proved ephemeral, dissolving into the pale sky before she could raise her camera.",
            image_url: null,
            image_caption: null,
          },
          {
            word: "laconic",
            tag: "adjective",
            meaning: "Using very few words; concise to the point of seeming terse.",
            synonyms: ["concise", "terse", "succinct"],
            antonyms: ["verbose", "wordy", "loquacious"],
            example: "A laconic one-word reply to a long message.",
            in_a_sentence:
              "Known for her laconic style, the judge summarized a three-hour argument in two crisp sentences.",
            image_url: null,
            image_caption: null,
          },
        ],
      },
      batch_upload_response: {
        results: [
          {
            index: 0,
            status: "created",
            id: "11111111-2222-4333-8444-555555555555",
          },
          {
            index: 1,
            status: "duplicate",
            message: "That normalized spelling already exists.",
          },
          {
            index: 2,
            status: "invalid",
            errors: [
              {
                field: "in_a_sentence",
                message: "Too small: expected string to have >=1 characters",
              },
            ],
          },
        ],
      },
      word_record: {
        id: "11111111-2222-4333-8444-555555555555",
        word: "ephemeral",
        normalized_word: "ephemeral",
        tag: "adjective",
        meaning: "Lasting for a very short time; quickly passing away.",
        synonyms: ["fleeting", "transient", "brief"],
        antonyms: ["enduring", "lasting", "permanent"],
        example: "An ephemeral summer storm or viral trend.",
        in_a_sentence:
          "The rainbow proved ephemeral, dissolving into the pale sky before she could raise her camera.",
        image_url: null,
        image_caption: null,
        next_review_at: "2026-11-27T05:30:00.000Z",
        review_interval_days: 0,
        created_at: "2026-11-27T05:30:00.000Z",
        updated_at: "2026-11-27T05:30:00.000Z",
      },
    },
  };
}

export function renderAgentSpecMarkdown(spec: AgentSpec): string {
  const lines: string[] = [
    `# ${spec.name} (v${spec.version})`,
    "",
    spec.description,
    "",
  ];

  if (spec.base_url) {
    lines.push(`**Base URL:** \`${spec.base_url}\``, "");
  }

  lines.push(
    "## Authentication",
    "",
    `- **Scheme:** Bearer token (\`${spec.authentication.header}\`)`,
    "- Required on **all** endpoints (including this instructions endpoint).",
    ...spec.authentication.notes.map((note) => `- ${note}`),
    "",
    "## Capabilities",
    "",
    "### Allowed",
    ...spec.capabilities.allowed.map((item) => `- ${item}`),
    "",
    "### Not allowed",
    ...spec.capabilities.not_allowed.map((item) => `- ${item}`),
    "",
    "## Endpoints",
    "",
  );

  for (const endpoint of spec.endpoints) {
    lines.push(`### \`${endpoint.method} ${endpoint.path}\``, "", endpoint.summary, "");
    if (endpoint.aliases?.length) {
      lines.push(
        `- **Aliases:** ${endpoint.aliases.map((alias) => `\`${alias}\``).join(", ")}`,
      );
    }
    lines.push(
      `- **Rate limit:** ${endpoint.rate_limit.max_requests} requests / ${endpoint.rate_limit.window_seconds}s (\`${endpoint.rate_limit.bucket}\` bucket)`,
    );
    if (endpoint.path_parameters) {
      lines.push("- **Path parameters:**");
      for (const [key, desc] of Object.entries(endpoint.path_parameters)) {
        lines.push(`  - \`${key}\`: ${desc}`);
      }
    }
    if (endpoint.query_parameters) {
      lines.push("- **Query parameters:**");
      for (const [key, desc] of Object.entries(endpoint.query_parameters)) {
        lines.push(`  - \`${key}\`: ${desc}`);
      }
    }
    if (endpoint.request_schema_ref) {
      lines.push(`- **Request body schema:** \`${endpoint.request_schema_ref}\``);
    }
    lines.push(`- **Response:** ${endpoint.response_summary}`, "");
  }

  lines.push(
    "## GRE Practice: SE and TC",
    "",
    ...spec.gre_practice.rules.map((rule) => `- ${rule}`),
    "",
    "### Example: GRE Question Upload",
    "",
    "```json",
    JSON.stringify(spec.gre_practice.example, null, 2),
    "```",
    "",
    "## Workflow",
    "",
    ...spec.instructions.workflow,
    "",
    "## Field Guidelines",
    "",
    ...Object.entries(spec.instructions.field_guidelines).map(
      ([field, guidance]) => `- **\`${field}\`**: ${guidance}`,
    ),
    "",
    "## Strict Rules",
    "",
    ...spec.instructions.strict_rules.map((rule) => `- ${rule}`),
    "",
    "## Limits & Duplicate Detection",
    "",
    `- **Max request body:** ${spec.limits.max_body_bytes} bytes (256 KiB)`,
    `- **Max image upload:** ${spec.limits.max_image_bytes} bytes (4 MiB); JPEG, PNG, or WebP`,
    `- **Max words per batch:** ${spec.limits.max_batch_size}`,
    `- **Field max lengths:** \`word\` ${spec.limits.word_max_length}, \`meaning\` ${spec.limits.meaning_max_length}, \`example\` ${spec.limits.example_max_length}, \`in_a_sentence\` ${spec.limits.in_a_sentence_max_length}, \`image_url\` ${spec.limits.image_url_max_length}, \`image_caption\` ${spec.limits.image_caption_max_length}`,
    `- **List limits:** up to ${spec.limits.list_max_items} items per \`synonyms\`/\`antonyms\` array, max ${spec.limits.list_item_max_length} chars each`,
    `- **Allowed \`tag\` values (optional):** ${spec.limits.allowed_tags.map((tag) => `\`${tag}\``).join(", ")}`,
    `- **Duplicate normalization:** \`${spec.duplicate_detection.normalization}\` — ${spec.duplicate_detection.behavior}`,
    "",
    "## JSON Schemas (Draft 2020-12)",
    "",
    "```json",
    JSON.stringify(spec.schemas, null, 2),
    "```",
    "",
    "## Example: Batch Upload Request",
    "",
    "```json",
    JSON.stringify(spec.examples.batch_upload_request, null, 2),
    "```",
    "",
    "## Example: Batch Upload Response",
    "",
    "```json",
    JSON.stringify(spec.examples.batch_upload_response, null, 2),
    "```",
    "",
  );

  return lines.join("\n");
}
