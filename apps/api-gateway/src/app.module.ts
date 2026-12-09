import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { GatewayConfigModule } from './config/config.module.js';
import type { GatewayEnvironment } from './config/environment.validation.js';
import { AuthProxyController } from './auth/auth-proxy.controller.js';
import { AuthProxyService } from './auth/auth-proxy.service.js';
import { HealthController } from './health.controller.js';
import { GatewayRateLimitingModule } from './rate-limiting/rate-limiting.module.js';
import { AuthRateLimitGuard } from './rate-limiting/auth-rate-limit.guard.js';

@Module({
  imports: [
    GatewayConfigModule,
    GatewayRateLimitingModule,
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<GatewayEnvironment, true>) => ({
        baseURL: config.get('ORDER_SERVICE_URL'),
      }),
    }),
  ],
  controllers: [HealthController, AuthProxyController],
  providers: [AuthProxyService, AuthRateLimitGuard],
})
export class AppModule {}
