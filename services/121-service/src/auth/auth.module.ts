import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';

import { ApiKeyStrategy } from '@121-service/src/strategies/api-key.strategy';
import { AzureAdStrategy } from '@121-service/src/strategies/azure-ad.strategy';
import { CookieJwtStrategy } from '@121-service/src/strategies/cookie-jwt.strategy';
import { UserModule } from '@121-service/src/user/user.module';

@Module({
  imports: [
    UserModule,
    PassportModule.register({ defaultStrategy: 'cookie-jwt' }),
  ],
  providers: [ApiKeyStrategy, AzureAdStrategy, CookieJwtStrategy],
})
export class AuthModule {}
