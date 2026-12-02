import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CreateDocumentDto } from './dto/create-document.dto';
import { DocumentsService } from './documents.service';

@Controller({ path: 'documents', version: '1' })
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(
    @Body() body: CreateDocumentDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.documents.create(body);
    response.status(result.idempotent ? 200 : 202);
    return { idempotent: result.idempotent, ...result.document };
  }

  @Get()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async list() {
    return { documents: await this.documents.list() };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  getOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.documents.get(id);
  }
}
