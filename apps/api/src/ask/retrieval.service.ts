import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { RetrievedChunk } from '../retrieval/citations';
import { roundScore } from '../retrieval/citations';
import { toVectorLiteral } from '../embeddings/vector';

type Row = {
  chunkId: string;
  documentId: string;
  title: string;
  content: string;
  score: number | string;
};

@Injectable()
export class RetrievalService {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    vector: number[],
    modelName: string,
    topK: number,
    workspaceId: string,
  ): Promise<RetrievedChunk[]> {
    const literal = toVectorLiteral(vector);
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT
        c.id AS "chunkId",
        c.document_id AS "documentId",
        d.title AS title,
        c.content AS content,
        1 - (c.embedding <=> ${literal}::vector) AS score
      FROM "chunks" c
      INNER JOIN "documents" d ON d.id = c.document_id
      WHERE d.deleted_at IS NULL
        AND d.workspace_id = ${workspaceId}::uuid
        AND d.status = 'READY'::document_status
        AND c.embedding IS NOT NULL
        AND c.embedding_model = ${modelName}
      ORDER BY c.embedding <=> ${literal}::vector
      LIMIT ${topK}
    `;
    return rows.map((row) => ({
      chunkId: row.chunkId,
      documentId: row.documentId,
      title: row.title,
      content: row.content,
      score: roundScore(Number(row.score)),
    }));
  }
}
