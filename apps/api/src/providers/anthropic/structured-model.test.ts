import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { observedMealSchema, revisedMealSchema } from '../../analysis/observation';
import { StructuredModel } from './structured-model';

const schema = z.object({ ok: z.boolean() });

/** Drives the real SDK against canned HTTP responses, so request and response shapes are real too. */
function setup(replies: { status?: number; stop?: string; text?: string }[], fallbacks = true) {
  const requests: { body: Record<string, unknown>; headers: Headers }[] = [];
  const client = new Anthropic({
    apiKey: 'test',
    maxRetries: 0,
    fetch: async (_url, init) => {
      requests.push({ body: JSON.parse(init?.body as string) as Record<string, unknown>, headers: new Headers(init?.headers) });
      const { status = 200, stop = 'end_turn', text = '{"ok":true}' } = replies[requests.length - 1] ?? {};
      const body =
        status === 200
          ? {
              id: 'msg', type: 'message', role: 'assistant', model: 'm', stop_reason: stop, stop_sequence: null,
              content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }],
              usage: { input_tokens: 1, output_tokens: 1 },
            }
          : { type: 'error', error: { type: 'x', message: 'x' } };
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    },
  });
  const model = new StructuredModel(client, { model: 'some-model', effort: 'low', fallbacks });
  return { requests, generate: (signal = new AbortController().signal) => model.generate(schema, 'system', [{ type: 'text', text: 'hi' }], signal) };
}

describe('StructuredModel', () => {
  it('returns the parsed object and asks for structured output', async () => {
    const { generate, requests } = setup([{}]);
    expect(await generate()).toEqual({ ok: true });
    expect(requests[0]?.body).toMatchObject({
      model: 'some-model',
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    expect(requests[0]?.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
  });

  it('leaves fallbacks out for models that do not support them', async () => {
    const { generate, requests } = setup([{}], false);
    await generate();
    expect(requests[0]?.body).not.toHaveProperty('fallbacks');
  });

  it.each([
    ['invalid JSON', { text: '{"ok":' }],
    ['the wrong shape', { text: '{"ok":"yes"}' }],
    ['a schema failure', { stop: 'schema_enforcement_failed', text: '' }],
    ['truncated output', { stop: 'max_tokens', text: '{"ok":true}' }],
  ])('retries once after %s', async (_, bad) => {
    const { generate, requests } = setup([bad, {}]);
    expect(await generate()).toEqual({ ok: true });
    expect(requests).toHaveLength(2);
  });

  it('gives up after a second unusable answer', async () => {
    await expect(setup([{ text: 'x' }, { text: 'x' }]).generate()).rejects.toMatchObject({ code: 'busy' });
  });

  it('does not retry a refusal, even one with partial text', async () => {
    const { generate, requests } = setup([{ stop: 'refusal', text: '{"ok' }]);
    await expect(generate()).rejects.toMatchObject({ code: 'declined' });
    expect(requests).toHaveLength(1);
  });

  it.each([429, 500, 529])('maps HTTP %i to busy', async (status) => {
    await expect(setup([{ status }]).generate()).rejects.toMatchObject({ code: 'busy' });
  });

  it('reports an analysis that ran out of time as busy', async () => {
    await expect(setup([{}]).generate(AbortSignal.abort())).rejects.toMatchObject({ code: 'busy' });
  });

  it('surfaces a bad key as our problem', async () => {
    await expect(setup([{ status: 401 }]).generate()).rejects.toBeInstanceOf(Anthropic.AuthenticationError);
  });

  it.each([observedMealSchema, revisedMealSchema])('can express the domain schemas', async (domainSchema) => {
    expect(z.toJSONSchema(domainSchema)).toMatchObject({ type: 'object' });
  });
});
