import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { AskService } from './ask.service';
import { AskDto } from './dto/ask.dto';

@Controller({ path: 'ask', version: '1' })
export class AskController {
  constructor(private readonly askService: AskService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  ask(@Body() body: AskDto) {
    return this.askService.ask(body.question);
  }
}
