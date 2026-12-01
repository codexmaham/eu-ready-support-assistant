import { ValidationPipeOptions } from '@nestjs/common';

/** Shared by the process and the unit test so the two cannot drift. */
export const validationPipeOptions: ValidationPipeOptions = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
};
