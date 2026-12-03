// The coach interface (spec §21, standing decision 6; issue B5). The model sits behind this one file,
// so changing provider changes this file and nothing else. Only netlify/functions/coach.js and
// scripts/coach-report.mjs may import it (tests/live/coach-boundary.test.js), because it holds the
// provider's SDK and is given the secret key.
//
// run() sends the fixed instructions, cached, then the household context, then what she gave the coach,
// and asks for JSON in the given schema. It never retries, and it gives up at timeoutMs, so the function
// can still write its coach_calls row before Netlify stops it. The server-side refusal fallback is off
// (Greg, 3 December 2026), so every line comes from COACH_MODEL and every call can be priced.

import Anthropic from '@anthropic-ai/sdk';

// Dollars per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing, checked on
// 3 December 2026. Cache writes are the five-minute rate. Cache hits are 0.05 times the input price for
// these two models, as the page's footnote gives it. Image input counts as input tokens. A model that is
// not here can't be priced, so the function refuses to call it.
export const PRICES = {
  'claude-sonnet-5-5': { input: 2.0, output: 10.0, cacheWrite: 2.5, cacheRead: 0.1 },
  'claude-opus-5-5': { input: 4.0, output: 20.0, cacheWrite: 5.0, cacheRead: 0.2 },
};

export const canPrice = (model) => Object.hasOwn(PRICES, model);

// usage: { input, output, cacheWrite, cacheRead } in tokens. Output includes thinking.
export function costOf(model, usage) {
  const price = PRICES[model];
  if (!price || !usage) return 0;
  const dollars = ((usage.input ?? 0) * price.input + (usage.output ?? 0) * price.output
    + (usage.cacheWrite ?? 0) * price.cacheWrite + (usage.cacheRead ?? 0) * price.cacheRead) / 1e6;
  return Math.round(dollars * 1e6) / 1e6;
}

const usageOf = (usage) => ({
  input: usage?.input_tokens ?? 0,
  output: usage?.output_tokens ?? 0,
  cacheWrite: usage?.cache_creation_input_tokens ?? 0,
  cacheRead: usage?.cache_read_input_tokens ?? 0,
});

// What she gave the coach as the model's content blocks: the photo first, then her words.
export function captureContent({ text, image }) {
  const blocks = [];
  if (image) blocks.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } });
  blocks.push({ type: 'text', text: text || '(She sent the photo with no words.)' });
  return blocks;
}

// outcome is 'ok', 'timeout', 'error', 'refusal' or 'invalid'.
export function createCoachModel({ apiKey, model, client = null }) {
  const anthropic = client ?? new Anthropic({ apiKey, maxRetries: 0 });
  return {
    model,
    async run({ instructions, context, content, schema, timeoutMs, thinking = true }) {
      try {
        const response = await anthropic.messages.create({
          model,
          max_tokens: 4096,
          system: [
            { type: 'text', text: instructions, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: context },
          ],
          messages: [{ role: 'user', content }],
          // Adaptive thinking is the model's default. Under a ten-second limit it runs without thinking,
          // which this model takes as between_tools.
          ...(thinking ? {} : { thinking: { type: 'between_tools' } }),
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        }, { timeout: timeoutMs });
        const usage = usageOf(response.usage);
        const priced = response.model && canPrice(response.model) ? response.model : model;
        const base = { usage, model: priced, cost: costOf(priced, usage), stopReason: response.stop_reason };
        if (response.stop_reason === 'refusal') return { ...base, outcome: 'refusal', json: null };
        const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
        try {
          return { ...base, outcome: 'ok', json: JSON.parse(text) };
        } catch {
          return { ...base, outcome: 'invalid', json: null };
        }
      } catch (error) {
        const empty = { usage: usageOf(null), model, cost: 0, json: null, stopReason: null };
        if (error instanceof Anthropic.APIConnectionTimeoutError) return { ...empty, outcome: 'timeout' };
        return { ...empty, outcome: 'error', status: error?.status ?? null };
      }
    },
  };
}
