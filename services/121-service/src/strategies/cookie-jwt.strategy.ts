import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';

import { env } from '@121-service/src/env';
import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { CookieNames } from '@121-service/src/shared/enum/cookie.enums';
import {
  INTERFACE_NAME_HEADER,
  InterfaceNames,
} from '@121-service/src/shared/enum/interface-names.enum';
import {
  getPermittedProgramAccessOrThrow,
  getProgramAccessOfUser,
} from '@121-service/src/strategies/endpoint-access.helper';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

@Injectable()
export class CookieJwtStrategy
  extends PassportStrategy(Strategy, 'cookie-jwt')
  implements OnModuleInit
{
  private userService: UserService;
  private userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService;

  constructor(private moduleRef: ModuleRef) {
    super({
      jwtFromRequest: (req: any) => {
        let token = null;
        const originInterface: InterfaceNames =
          req.headers[INTERFACE_NAME_HEADER];

        if (req && req.cookies) {
          switch (originInterface) {
            case InterfaceNames.portal:
              token = req.cookies[CookieNames.portal];
              break;

            default:
              token = req.cookies[CookieNames.general];
              break;
          }
          req.token = token;
          return token;
        }
        return token;
      },
      ignoreExpiration: false,
      secretOrKey: env.SECRETS_121_SERVICE_SECRET,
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

  async validate(request: any, payload: UserRequestData): Promise<any> {
    const authParams =
      request.authenticationParameters as AuthenticatedUserParameters;

    // This is an early return to allow the guard to be at the top of the controller and the decorator at the specific endpoints we want to protect.
    if (!authParams?.isGuarded) {
      return true;
    }

    const programId: string | undefined = request.params.programId;

    const permittedProgramAccess = await getPermittedProgramAccessOrThrow({
      authParams,
      programId,
      userId: payload.id,
      isAdmin: payload.admin === true,
      isOrganizationAdmin: payload.isOrganizationAdmin === true,
      userService: this.userService,
    });
    const username = (payload.username ?? '').toLowerCase();
    const user = await this.userService.findUserAccessByUsernameOrThrow({
      username,
    });
    if (user.userType !== UserType.aidWorker) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const userToken: UserRequestData = {
      id: payload.id,
      username,
      exp: payload.exp,
      admin: payload.admin,
      ...(permittedProgramAccess ??
        getProgramAccessOfUser({
          user,
          programId,
          userService: this.userService,
          userAccessGroupAssignmentsService:
            this.userAccessGroupAssignmentsService,
        })),
      isOrganizationAdmin: payload.isOrganizationAdmin,
    };
    return userToken;
  }
}
