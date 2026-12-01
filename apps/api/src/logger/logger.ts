import { pino } from 'pino';
import { requestContext } from './request-context';

const level = process.env.LOG_LEVEL ?? 'info';
const pretty =
  process.env.NODE_ENV === 'development' && level !== 'silent';

export const logger = pino({
  level,
  base: { service: 'eu-ready-support-assistant-api', slice: 1 },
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
  ...(pretty
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, singleLine: true },
        },
      }
    : {}),
});
