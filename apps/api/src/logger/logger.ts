import { pino } from 'pino';
import { scrubLogText } from '../privacy/pii/redact';
import { requestContext } from './request-context';

const level = process.env.LOG_LEVEL ?? 'info';
const pretty =
  process.env.NODE_ENV === 'development' && level !== 'silent';

type LineSink = (line: string) => void;

let testSink: LineSink | null = null;

/**
 * Test hook: capture every serialized log line instead of writing to stdout.
 * Returns a function that restores stdout.
 */
export function captureLogLines(sink: LineSink): () => void {
  testSink = sink;
  return () => {
    testSink = null;
  };
}

const destination = {
  write(line: string) {
    if (testSink) {
      testSink(line);
      return;
    }
    process.stdout.write(line);
  },
};

const options: pino.LoggerOptions = {
  level,
  base: { service: 'eu-ready-support-assistant-api', slice: 4 },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label) {
      return { level: label };
    },
  },
  mixin() {
    const store = requestContext.getStore();
    return store ? { requestId: store.requestId } : {};
  },
  // Every serialized line passes through `scrubLogText` before it reaches
  // stdout or the dev pretty transport. That is a backstop for emails, IBANs,
  // and card numbers: call sites still must not log questions, document text,
  // or credentials in the first place.
  hooks: {
    streamWrite: (line: string) => scrubLogText(line),
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'question',
      'body',
      'email',
      '*.email',
      'password',
      '*.password',
    ],
    censor: '[REDACTED]',
  },
  ...(pretty
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, singleLine: true },
        },
      }
    : {}),
};

export const logger = pretty ? pino(options) : pino(options, destination);
