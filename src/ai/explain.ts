/**
 * "Explain this result" with Claude (live mode). The site has no server, so the browser calls the Claude API with
 * the visitor's own key, which is sent only to the API.
 *
 * Claude gets the engine's facts and writes the explanation in words, citing the facts behind each point;
 * checkExplanation rejects any answer with a number of its own.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { COMPANY } from "../engine/masterdata";
import { checkExplanation, type Explanation, type Fact } from "../engine/explain";

export const MODEL = "claude-opus-5-6";

export class ExplainError extends Error {}

const PointSchema = z.object({ text: z.string(), fact_ids: z.array(z.string()) });
export const ExplanationSchema = z.object({
  headline: PointSchema,
  points: z.array(PointSchema),
  caveat: z.string().nullable(),
});

export function explainSystemPrompt(facts: readonly Fact[]): string {
  return [
    `You explain the AI cost and benefit figures of ${COMPANY.name}, an imagined company, to its CFO and CIO.`,
    "Every figure has been calculated by the finance engine and is listed in the facts below as id, label and value.",
    "",
    "Write a short explanation: a one-sentence headline, then three to six points covering why spend differs from budget,",
    "whether AI pays back this year and what the forecast for next year rests on, and what agent work costs against developer work.",
    "",
    "Rules:",
    "- Use only numbers from the facts, written exactly as in their value (you may drop a leading + or - sign and say over or under instead).",
    "- Never calculate, round, add up or invent a number, in digits or in words. If a figure you want is not a fact, describe it without a number.",
    "- For the headline and for each point, list in fact_ids the id of every fact whose number or text it uses, years and months included.",
    "- Never add soft savings to a benefit, and never credit AI with headcount cuts beyond the benefit credited to agents.",
    "- The caveat states one limitation in words and contains no numbers; use null if there is none.",
    "- Plain business English, no jargon, no markdown.",
    "",
    "Facts:",
    JSON.stringify(facts),
  ].join("\n");
}

export interface ExplainAnswer {
  explanation: Explanation;
  /** The model that answered. */
  source: string;
}

export async function explainWithClaude(facts: readonly Fact[], how: { apiKey: string; fetch?: typeof fetch }): Promise<ExplainAnswer> {
  const client = new Anthropic({ apiKey: how.apiKey, dangerouslyAllowBrowser: true, ...(how.fetch ? { fetch: how.fetch } : {}) });
  let answer: ExplainAnswer;
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(ExplanationSchema) },
      system: explainSystemPrompt(facts),
      messages: [{ role: "user", content: "Explain this result." }],
    });
    if (response.stop_reason === "refusal") throw new ExplainError("Claude declined to explain this result. Try again, or use the prepared explanation.");
    if (response.stop_reason === "max_tokens") throw new ExplainError("The explanation was cut off. Try again.");
    if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new ExplainError("Claude's answer did not match the explanation format. Try again.");
    answer = { explanation: response.parsed_output, source: response.model };
  } catch (error) {
    if (error instanceof ExplainError) throw error;
    if (error instanceof Anthropic.AuthenticationError) throw new ExplainError("The API key was not accepted.");
    if (error instanceof Anthropic.PermissionDeniedError) throw new ExplainError("This API key may not use this model.");
    if (error instanceof Anthropic.RateLimitError) throw new ExplainError("Rate limit reached. Wait a moment and try again.");
    if (error instanceof Anthropic.APIConnectionError) throw new ExplainError("Could not reach the Claude API. Check the connection.");
    if (error instanceof Anthropic.APIError) throw new ExplainError(`The Claude API returned an error (${error.status}).`);
    // parse() throws a plain SDK error when the JSON is cut short or does not fit the schema.
    if (error instanceof Anthropic.AnthropicError) throw new ExplainError("Claude's answer did not match the explanation format. Try again.");
    throw error;
  }
  const problems = checkExplanation(answer.explanation, facts);
  if (problems.length) throw new ExplainError(`The explanation was rejected because it did not tie to the engine's figures: ${problems[0]}`);
  return answer;
}
