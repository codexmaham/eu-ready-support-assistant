import { createHash } from 'node:crypto';
import { DocumentStatus } from '@prisma/client';

export type DocumentStatusLabel = 'queued' | 'processing' | 'ready' | 'failed';

const LABELS: Record<DocumentStatus, DocumentStatusLabel> = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  READY: 'ready',
  FAILED: 'failed',
};

export function statusLabel(status: DocumentStatus): DocumentStatusLabel {
  return LABELS[status];
}

export function contentChecksum(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex');
}

export type DocumentRecord = {
  id: string;
  title: string;
  sourceUri: string;
  checksum: string;
  byteSize: number;
  status: DocumentStatus;
  errorMessage: string | null;
  updatedAt: Date;
  _count?: { chunks: number };
};

export type DocumentView = {
  id: string;
  title: string;
  sourceUri: string;
  checksum: string;
  byteSize: number;
  status: DocumentStatusLabel;
  errorMessage: string | null;
  chunkCount: number;
  updatedAt: string;
};

export function toDocumentView(document: DocumentRecord): DocumentView {
  return {
    id: document.id,
    title: document.title,
    sourceUri: document.sourceUri,
    checksum: document.checksum,
    byteSize: document.byteSize,
    status: statusLabel(document.status),
    errorMessage: document.errorMessage,
    chunkCount: document._count?.chunks ?? 0,
    updatedAt: document.updatedAt.toISOString(),
  };
}
