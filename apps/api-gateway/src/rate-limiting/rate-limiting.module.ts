import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from 'redis';
import type { RedisClientType } from 'redis';
import { GatewayConfigModule } from '../config/config.module.js';
import type { GatewayEnvironment } from '../config/environment.validation.js';
import {
  GATEWAY_REDIS_CLIENT,
  RedisRateLimitService,
} from './redis-rate-limit.service.js';

@Module({
  imports: [GatewayConfigModule],
  providers: [
    {
      provide: GATEWAY_REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (
        config: ConfigService<GatewayEnvironment, true>,
      ): RedisClientType =>
        createClient({
          url: config.get('REDIS_URL'),
          disableOfflineQueue: true,
          socket: {
            connectTimeout: 1_000,
            reconnectStrategy: (retries) =>
              Math.min(Math.max(retries, 1) * 250, 5_000),
          },
        }),
    },
    RedisRateLimitService,
  ],
  exports: [RedisRateLimitService],
})
export class GatewayRateLimitingModule {}
