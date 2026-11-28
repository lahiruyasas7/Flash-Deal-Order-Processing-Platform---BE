import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { registerRequestSchema, type RegisterRequest } from './auth.schemas.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

@Controller('api/v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(
    @Body(new ZodValidationPipe(registerRequestSchema))
    input: RegisterRequest,
  ) {
    return this.authService.register(input);
  }
}
