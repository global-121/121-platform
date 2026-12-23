import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';

@Injectable()
export class AuthenticatedUserGuard
  // The API key strategy is last, so a request with a valid cookie or Entra token is authenticated by that, also when it has an API key
  extends AuthGuard(['cookie-jwt', 'azure-ad', 'api-key'])
  implements CanActivate
{
  public constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const endpointParameters = this.reflector.get<AuthenticatedUserParameters>(
      'authenticationParameters',
      context.getHandler(),
    );
    const request = context.switchToHttp().getRequest();
    request.authenticationParameters = endpointParameters;
    if (!endpointParameters?.isGuarded) {
      return true;
    }
    return super.canActivate(context);
  }
}
