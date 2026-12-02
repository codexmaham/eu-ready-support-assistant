import { OPENAI_CHAT_MODEL } from '../embeddings/embedding.constants';
import { keepRetrievedCitations, type RetrievedChunk } from './citations';

export type LlmAnswer = {
  known: boolean;
  answer: string;
  chunks: RetrievedChunk[];
};

type ModelPayload = {
  answer?: unknown;
  citationChunkIds?: unknown;
};

/**
 * Optional answer path. The model may only cite chunk ids we retrieved.
 * Ids it invents are dropped. If none of its ids were retrieved, the answer
 * text is discarded and the caller should say it does not know.
 */
export async function answerWithOpenAi(input: {
  apiKey: string;
  model?: string;
  question: string;
  retrieved: RetrievedChunk[];
}): Promise<LlmAnswer> {
  const model = input.model ?? OPENAI_CHAT_MODEL;
  const packed = input.retrieved
    .map(
      (chunk) =>
        `[${chunk.chunkId}] ${chunk.title}\n${chunk.content.trim()}`,
    )
    .join('\n\n');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: [
            'You answer questions about Harborleaf, a fictional EU SaaS, using only the chunks below.',
            'If the chunks do not contain the answer, return {"answer":"I don\'t know.","citationChunkIds":[]}.',
            'Do not use outside knowledge. Every citationChunkIds entry must be copied from the chunk ids in brackets.',
            'Return JSON: {"answer": string, "citationChunkIds": string[]}.',
          ].join(' '),
        },
        {
          role: 'user',
          content: `Question: ${input.question}\n\nChunks:\n${packed}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`OpenAI chat failed with HTTP ${response.status}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenAI chat returned an empty message');
  }
  let parsed: ModelPayload;
  try {
    parsed = JSON.parse(content) as ModelPayload;
  } catch {
    throw new Error('OpenAI chat did not return JSON');
  }
  return interpretModelAnswer(parsed, input.retrieved);
}

export function interpretModelAnswer(
  parsed: ModelPayload,
  retrieved: readonly RetrievedChunk[],
): LlmAnswer {
  const cited = keepRetrievedCitations(
    Array.isArray(parsed.citationChunkIds) ? parsed.citationChunkIds : [],
    retrieved,
  );
  const answer = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
  if (cited.length === 0 || answer.length === 0) {
    return { known: false, answer: '', chunks: [] };
  }
  return { known: true, answer, chunks: cited };
}
