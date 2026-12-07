import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

@Injectable()
export class Argon2PasswordHasher {
  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(
    password: string,
    passwordHash: string | null,
  ): Promise<boolean> {
    if (passwordHash === null) {
      await this.hash(password);
      return false;
    }

    return argon2.verify(passwordHash, password);
  }
}
