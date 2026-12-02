export type PiiType = 'EMAIL' | 'PHONE' | 'IBAN' | 'CARD' | 'IP' | 'NAME';

export const PII_TYPES: readonly PiiType[] = ['EMAIL', 'IBAN', 'CARD', 'IP', 'PHONE', 'NAME'];

/** A span in the original text. `end` is exclusive. */
export type PiiMatch = {
  type: PiiType;
  start: number;
  end: number;
  value: string;
};

export type Detector = (text: string) => PiiMatch[];
