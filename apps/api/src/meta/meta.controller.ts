import { Controller, Get, Header } from '@nestjs/common';
import { sliceStatus } from './slice-status';

@Controller({ path: 'meta', version: '1' })
export class MetaController {
  @Get()
  @Header('Cache-Control', 'no-store')
  getMeta() {
    return {
      ...structuredClone(sliceStatus),
      oauth: {
        github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
      },
    };
  }
}
