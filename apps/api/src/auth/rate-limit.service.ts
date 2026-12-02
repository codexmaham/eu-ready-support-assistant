import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RateLimitException } from './rate-limit.exception';

@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async enforce(key: string, limit: number, windowMs: number): Promise<void> {
    const result = await this.consume(key, limit, windowMs);
    if (!result.allowed) {
      throw new RateLimitException(result.retryAfter);
    }
  }

  async consume(
    key: string,
    limit: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; retryAfter: number }> {
    const now = Date.now();
    const redisKey = `rl:${key}`;
    const member = `${now}:${Math.random().toString(16).slice(2)}`;
    const results = await this.redis.client
      .multi()
      .zremrangebyscore(redisKey, 0, now - windowMs)
      .zadd(redisKey, now, member)
      .zcard(redisKey)
      .pexpire(redisKey, windowMs)
      .exec();
    const count = Number(results?.[2]?.[1] ?? 0);
    if (count <= limit) {
      return { allowed: true, retryAfter: 0 };
    }
    const oldest = await this.redis.client.zrange(redisKey, 0, 0, 'WITHSCORES');
    const oldestScore = Number(oldest[1] ?? now);
    const retryAfter = Math.max(1, Math.ceil((oldestScore + windowMs - now) / 1000));
    return { allowed: false, retryAfter };
  }
}
