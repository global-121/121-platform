import {
  HttpStatus,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { HttpException } from '@nestjs/common/exceptions/http.exception';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, SecretOrKeyProvider, Strategy } from 'passport-jwt';

import { env } from '@121-service/src/env';
import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { createAzureAdSigningKeyProvider } from '@121-service/src/strategies/azure-ad-signing-keys';
import { AZURE_AD_SIGNING_ALGORITHM } from '@121-service/src/strategies/azure-ad-token.const';
import {
  hasRequiredScope,
  isIssuedByTenantOfToken,
} from '@121-service/src/strategies/azure-ad-token-validation.helper';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserAccess, UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

const ENTRA_SIGNING_KEYS_URL =
  'https://login.microsoftonline.com/common/discovery/v2.0/keys';
const CLOCK_TOLERANCE_IN_SECONDS = 300;

const rejectEveryToken: SecretOrKeyProvider = (
  _request,
  _rawJwtToken,
  done,
) => {
  done(new Error('Azure Entra client id is not configured'));
};

function getTokenVerificationOptions(): {
  secretOrKeyProvider: SecretOrKeyProvider;
  audience?: string[];
} {
  const clientId = env.AZURE_ENTRA_CLIENT_ID;

  if (!clientId) {
    return { secretOrKeyProvider: rejectEveryToken };
  }

  return {
    secretOrKeyProvider: createAzureAdSigningKeyProvider({
      signingKeysUrl: new URL(ENTRA_SIGNING_KEYS_URL),
    }),
    audience: [clientId, `spn:${clientId}`],
  };
}

@Injectable()
export class AzureAdStrategy
  extends PassportStrategy(Strategy, 'azure-ad')
  implements OnModuleInit
{
  private userService: UserService;
  private userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService;
  constructor(private moduleRef: ModuleRef) {
    super({
      ...getTokenVerificationOptions(),
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      algorithms: [AZURE_AD_SIGNING_ALGORITHM],
      jsonWebTokenOptions: { clockTolerance: CLOCK_TOLERANCE_IN_SECONDS },
      passReqToCallback: true,
    });
  }

  async onModuleInit(): Promise<void> {
    const contextId = ContextIdFactory.create();
    this.userService = await this.moduleRef.resolve(UserService, contextId, {
      strict: false,
    });
    this.userAccessGroupAssignmentsService = this.moduleRef.get(
      UserAccessGroupAssignmentsService,
      { strict: false },
    );
  }

  async validate(request: any, payload: any): Promise<any> {
    if (
      !payload ||
      !(!!payload.unique_name || !!payload.preferred_username) ||
      !payload.exp
    ) {
      throw new UnauthorizedException();
    }

    if (
      !isIssuedByTenantOfToken({
        issuer: payload.iss,
        tenantId: payload.tid,
      }) ||
      !hasRequiredScope({ scopes: payload.scp })
    ) {
      throw new UnauthorizedException();
    }

    let user: UserAccess;
    const usernamePayload: string =
      payload.unique_name?.toLowerCase() ||
      payload.preferred_username?.toLowerCase();
    const splitUsernamePayload = usernamePayload.split('mail#');
    const username =
      splitUsernamePayload.length > 1
        ? splitUsernamePayload[1]
        : usernamePayload;

    const authParams =
      request.authenticationParameters as AuthenticatedUserParameters;

    // This is an early return to allow the guard to be at the top of the controller and the decorator at the specific endpoints we want to protect.
    if (!authParams?.isGuarded) {
      return true;
    }

    try {
      // Try to find user by username (this is an email address in our case)
      user = await this.userService.findUserAccessByUsernameOrThrow({
        username,
      });

      if (!user.isEntraUser) {
        await this.userService.updateUser({
          id: user.id,
          isEntraUser: true,
        });
      }
      // Update last login only once per day (instead of on every request)
      const today = new Date();
      const lastLogin = user.lastLogin;
      if (
        !lastLogin ||
        today.getDate() !== lastLogin.getDate() ||
        today.getMonth() !== lastLogin.getMonth() ||
        today.getFullYear() !== lastLogin.getFullYear()
      ) {
        await this.userService.updateUser({
          id: user.id,
          lastLogin: new Date(),
        });
      }
    } catch (error: Error | unknown) {
      throw new HttpException(
        { message: 'Unknown user account or authentication failed.' },
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (authParams.permissions) {
      if (!request.params.programId) {
        throw new HttpException(
          'Endpoint is missing programId parameter',
          HttpStatus.BAD_REQUEST,
        );
      }
      const hasPermission = await this.userService.canActivate(
        authParams.permissions,
        request.params.programId,
        user.id,
      );
      if (!hasPermission) {
        throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
      }
    } else if (authParams.isAdmin) {
      if (!user.admin) {
        throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
      }
    } else if (authParams.isOrganizationAdmin) {
      if (!user.isOrganizationAdmin) {
        throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
      }
    }

    const userToken: UserRequestData = {
      id: user.id,
      username: user.username,
      exp: payload.exp,
      admin: user.admin,
      scope: request.params.programId
        ? this.userService.getScopeForUser(user, request.params.programId)
        : '',
      accessGroups: request.params.programId
        ? this.userAccessGroupAssignmentsService.getAccessGroupsForUser({
            programAssignments: user.programAssignments,
            programId: request.params.programId,
          })
        : [],
      isOrganizationAdmin: payload.isOrganizationAdmin,
    };
    return userToken;
  }
}
