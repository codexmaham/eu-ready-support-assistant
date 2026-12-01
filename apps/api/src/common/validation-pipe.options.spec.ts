import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import { validationPipeOptions } from './validation-pipe.options';

class SampleBody {
  @IsString()
  @IsNotEmpty()
  name!: string;
}

describe('ValidationPipe options', () => {
  const pipe = new ValidationPipe(validationPipeOptions);

  it('rejects fields that are not on the DTO', async () => {
    await expect(
      pipe.transform(
        { name: 'desk', extra: true },
        { type: 'body', metatype: SampleBody },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an empty required string', async () => {
    await expect(
      pipe.transform({ name: '' }, { type: 'body', metatype: SampleBody }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a body that matches the DTO', async () => {
    await expect(
      pipe.transform({ name: 'desk' }, { type: 'body', metatype: SampleBody }),
    ).resolves.toEqual({ name: 'desk' });
  });
});
