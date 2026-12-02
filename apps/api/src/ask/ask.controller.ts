import { Body, Controller, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { AccessClaims } from '../auth/access-claims';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccessAuthGuard } from '../auth/guards/access-auth.guard';
import { RateLimitService } from '../auth/rate-limit.service';
import { AskService } from './ask.service';
import { AskDto } from './dto/ask.dto';

const ASK_LIMIT = 30;
const ASK_WINDOW_MS = 60_000;

@Controller({ path: 'ask', version: '1' })
@UseGuards(AccessAuthGuard)
export class AskController {
  constructor(
    private readonly askService: AskService,
    private readonly rates: RateLimitService,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async ask(@CurrentUser() user: AccessClaims, @Body() body: AskDto) {
    await this.rates.enforce(`ask:user:${user.sub}`, ASK_LIMIT, ASK_WINDOW_MS);
    return this.askService.ask(body.question, { userId: user.sub, workspaceId: user.workspaceId });
  }
}
