import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/** Validates a request body or query against a Zod schema at the edge of the API. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) throw new BadRequestException({ code: 'bad_request', message: r.error.issues[0]?.message ?? 'Invalid input', details: r.error.issues });
    return r.data;
  }
}
