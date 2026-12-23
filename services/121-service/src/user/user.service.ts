import { HttpStatus, Inject, Injectable, Scope } from '@nestjs/common';
import { HttpException } from '@nestjs/common/exceptions/http.exception';
import { REQUEST } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import * as jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { Equal, FindOptionsWhere, In, Repository } from 'typeorm';

import { IS_DEVELOPMENT } from '@121-service/src/config';
import { DEFAULT_DISPLAY_NAME } from '@121-service/src/emails/emails.const';
import { env } from '@121-service/src/env';
import { AssignedAccessGroupResult } from '@121-service/src/programs/access-group-levels/interfaces/assigned-access-group-result.interface';
import { ProgramEntity } from '@121-service/src/programs/entities/program.entity';
import { AccessGroupLevelAssignment } from '@121-service/src/programs/program-aidworker-assignments/interfaces/access-group-level-assignment.interface';
import { ProgramAidworkerAssignmentRepository } from '@121-service/src/programs/program-aidworker-assignments/program-aidworker-assignment.repository';
import { CookieNames } from '@121-service/src/shared/enum/cookie.enums';
import {
  INTERFACE_NAME_HEADER,
  InterfaceNames,
} from '@121-service/src/shared/enum/interface-names.enum';
import { PostgresStatusCodes } from '@121-service/src/shared/enum/postgres-status-codes.enum';
import { ScopedUserRequest } from '@121-service/src/shared/scoped-user-request';
import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import {
  CreateProgramAssignmentDto,
  UpdateProgramAssignmentDto,
} from '@121-service/src/user/dto/assign-aw-to-program.dto';
import { AssignedAccessGroupDto } from '@121-service/src/user/dto/assigned-access-group.dto';
import { changePasswordWithoutCurrentPasswordDto } from '@121-service/src/user/dto/change-password-without-current-password.dto';
import { CookieSettingsDto } from '@121-service/src/user/dto/cookie-settings.dto';
import { CreateUsersDto } from '@121-service/src/user/dto/create-user.dto';
import { CreateUserRoleDto } from '@121-service/src/user/dto/create-user-role.dto';
import { FindUserReponseDto } from '@121-service/src/user/dto/find-user-response.dto';
import { GetUserReponseDto } from '@121-service/src/user/dto/get-user-response.dto';
import { LoginResponseDto } from '@121-service/src/user/dto/login-response.dto';
import { LoginUserDto } from '@121-service/src/user/dto/login-user.dto';
import {
  UpdateUserDto,
  UpdateUserPasswordDto,
} from '@121-service/src/user/dto/update-user.dto';
import { UpdateUserRoleDto } from '@121-service/src/user/dto/update-user-role.dto';
import {
  AssignmentResponseDTO,
  UserRoleResponseDTO,
} from '@121-service/src/user/dto/userrole-response.dto';
import { PermissionEntity } from '@121-service/src/user/entities/permissions.entity';
import { UserEntity } from '@121-service/src/user/entities/user.entity';
import { UserRoleEntity } from '@121-service/src/user/entities/user-role.entity';
import { LoginOneTimePasswordAuditEventName } from '@121-service/src/user/enum/login-one-time-password-audit-event-name.enum';
import { LoginOneTimePasswordRequestOutcome } from '@121-service/src/user/enum/login-one-time-password-request-outcome.enum';
import { LoginOneTimePasswordUserFailureReason } from '@121-service/src/user/enum/login-one-time-password-user-failure-reason.enum';
import { MachineUserAssignmentAction } from '@121-service/src/user/enum/machine-user-assignment-action.enum';
import { MachineUserAuditEventName } from '@121-service/src/user/enum/machine-user-audit-event-name.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { CreateMachineUserParams } from '@121-service/src/user/interfaces/create-machine-user-params.interface';
import { CreateMachineUserResult } from '@121-service/src/user/interfaces/create-machine-user-result.interface';
import { CreateUserParams } from '@121-service/src/user/interfaces/create-user-params.interface';
import { DeleteUserParams } from '@121-service/src/user/interfaces/delete-user-params.interface';
import { UserData, UserRO } from '@121-service/src/user/user.interface';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';
import { UserApiKeyEntity } from '@121-service/src/user/user-api-keys/user-api-key.entity';
import { UserApiKeysService } from '@121-service/src/user/user-api-keys/user-api-keys.service';
import { UserEmailsService } from '@121-service/src/user/user-emails/user-emails.service';
import { ONE_TIME_PASSWORD_EXPIRATION_MINUTES } from '@121-service/src/user/user-one-time-password/user-one-time-password.const';
import { UserOneTimePasswordsService } from '@121-service/src/user/user-one-time-password/user-one-time-passwords.service';
import { isSameAsString } from '@121-service/src/utils/comparison.helper';
const tokenExpirationHours = 33; // We picked a 33 hour window because it's 1 day + 8 hour working day + 1 hour buffer, to minimize the chance of a token expiring during a working day.
const MS_PER_HOUR = 3_600_000;
@Injectable({ scope: Scope.REQUEST })
export class UserService {
  @InjectRepository(UserEntity)
  private readonly userRepository: Repository<UserEntity>;
  @InjectRepository(PermissionEntity)
  private readonly permissionRepository: Repository<PermissionEntity>;
  @InjectRepository(UserRoleEntity)
  private readonly userRoleRepository: Repository<UserRoleEntity>;
  @InjectRepository(ProgramEntity)
  private readonly programRepository: Repository<ProgramEntity>;

  public constructor(
    @Inject(REQUEST) private readonly request: ScopedUserRequest,
    private readonly userEmailsService: UserEmailsService,
    private readonly userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService,
    private readonly assignmentRepository: ProgramAidworkerAssignmentRepository,
    private readonly userOneTimePasswordsService: UserOneTimePasswordsService,
    private readonly userApiKeysService: UserApiKeysService,
    private readonly azureLogService: AzureLogService,
  ) {}

  public async login(loginUserDto: LoginUserDto): Promise<LoginResponseDto> {
    const userEntity = await this.matchPassword(loginUserDto);

    if (!userEntity) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return await this.buildLoginResponse({ userEntity });
  }

  private async buildLoginResponse({
    userEntity,
  }: {
    userEntity: UserEntity;
  }): Promise<LoginResponseDto> {
    const token = this.generateJWT(userEntity);
    const user = await this.buildUserRO(userEntity);

    const cookieSettings = this.buildCookieByRequest(token);
    userEntity.lastLogin = new Date();
    await this.userRepository.save(userEntity);
    return { userRo: user, cookieSettings, token };
  }

  // Process the request in the background without awaiting it,
  // so the response time does not reveal whether the user exists
  public requestLoginOneTimePassword({ username }: { username: string }): void {
    void this.processLoginOneTimePasswordRequest({ username }).catch(
      (error: unknown) => {
        this.logBackgroundError({
          message: 'Failed to process login one-time password request',
          cause: error,
        });
      },
    );
  }

  private async processLoginOneTimePasswordRequest({
    username,
  }: {
    username: string;
  }): Promise<void> {
    const email = username.toLowerCase();
    const user = await this.userRepository.findOne({
      where: { username: Equal(email) },
    });

    if (!user || user.userType !== UserType.aidWorker) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.requested,
        details: { outcome: LoginOneTimePasswordRequestOutcome.unknownUser },
      });
      return;
    }

    if (this.signsInWithEntra({ isEntraUser: user.isEntraUser })) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.requested,
        userId: user.id,
        details: { outcome: LoginOneTimePasswordRequestOutcome.entraUser },
      });
      return;
    }

    const createOneTimePasswordResult =
      await this.userOneTimePasswordsService.createOneTimePassword({
        userId: user.id,
      });
    if (!createOneTimePasswordResult) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.requested,
        userId: user.id,
        details: { outcome: LoginOneTimePasswordRequestOutcome.refused },
      });
      return;
    }

    this.trackLoginOneTimePasswordEvent({
      name: LoginOneTimePasswordAuditEventName.requested,
      userId: user.id,
      details: { outcome: LoginOneTimePasswordRequestOutcome.issued },
    });

    this.sendLoginOneTimePasswordEmailInBackground({
      email,
      recipientName: user.displayName,
      oneTimePassword: createOneTimePasswordResult.oneTimePassword,
    });
  }

  private signsInWithEntra({ isEntraUser }: { isEntraUser: boolean }): boolean {
    return env.USE_SSO_AZURE_ENTRA || isEntraUser;
  }

  // Never include the one-time password, its hash or the username in the event properties
  private trackLoginOneTimePasswordEvent({
    name,
    userId,
    details,
  }: {
    name: LoginOneTimePasswordAuditEventName;
    userId?: number;
    details?: Record<string, string>;
  }): void {
    this.azureLogService.trackEvent({
      name,
      properties: {
        ...details,
        ...(userId === undefined ? {} : { userId: String(userId) }),
      },
    });
  }

  private sendLoginOneTimePasswordEmailInBackground({
    email,
    recipientName,
    oneTimePassword,
  }: {
    email: string;
    recipientName: string;
    oneTimePassword: string;
  }): void {
    this.userEmailsService
      .sendLoginOneTimePassword({
        email,
        recipientName,
        oneTimePassword,
        expirationMinutes: ONE_TIME_PASSWORD_EXPIRATION_MINUTES,
      })
      .catch((error: unknown) => {
        this.logBackgroundError({
          message: 'Failed to send login one-time password email',
          cause: error,
        });
      });
  }

  // Background work has no caller to throw to, and logError itself throws
  // when Azure is not configured, so a failure here must never escape
  private logBackgroundError({
    message,
    cause,
  }: {
    message: string;
    cause: unknown;
  }): void {
    try {
      this.azureLogService.logError(new Error(message, { cause }), false);
    } catch (loggingError) {
      console.error(`${message}, and logging it failed`, loggingError);
    }
  }

  public async loginWithOneTimePassword({
    username,
    oneTimePassword,
  }: {
    username: string;
    oneTimePassword: string;
  }): Promise<LoginResponseDto> {
    const userEntity = await this.userRepository.findOne({
      where: { username: Equal(username.toLowerCase()) },
    });

    if (!userEntity || userEntity.userType !== UserType.aidWorker) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.failed,
        details: { reason: LoginOneTimePasswordUserFailureReason.unknownUser },
      });
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    if (this.signsInWithEntra({ isEntraUser: userEntity.isEntraUser })) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.failed,
        userId: userEntity.id,
        details: { reason: LoginOneTimePasswordUserFailureReason.entraUser },
      });
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const verifyOneTimePasswordResult =
      await this.userOneTimePasswordsService.verifyOneTimePassword({
        userId: userEntity.id,
        oneTimePassword,
      });

    if (!verifyOneTimePasswordResult.isVerified) {
      this.trackLoginOneTimePasswordEvent({
        name: LoginOneTimePasswordAuditEventName.failed,
        userId: userEntity.id,
        details: { reason: verifyOneTimePasswordResult.failureReason },
      });
      if (verifyOneTimePasswordResult.lockedUntil) {
        this.trackLoginOneTimePasswordEvent({
          name: LoginOneTimePasswordAuditEventName.locked,
          userId: userEntity.id,
          details: {
            lockedUntil: verifyOneTimePasswordResult.lockedUntil.toISOString(),
          },
        });
      }
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const loginResponse = await this.buildLoginResponse({ userEntity });
    this.trackLoginOneTimePasswordEvent({
      name: LoginOneTimePasswordAuditEventName.succeeded,
      userId: userEntity.id,
    });
    return loginResponse;
  }

  public async canActivate(
    permissions: PermissionEnum[],
    programId: string | number,
    userId: number,
  ): Promise<boolean> {
    // if programId is not a number then it is not a programId so a user does not have access
    const numericProgramId = Number(programId);

    if (
      Number.isNaN(numericProgramId) ||
      !permissions ||
      permissions.length === 0
    ) {
      return false;
    }

    const requiredPermissions = new Set(permissions);

    const programAssignment = await this.assignmentRepository.findOne({
      where: {
        userId: Equal(userId),
        programId: Equal(numericProgramId),
      },
      relations: { roles: { permissions: true } },
    });
    if (!programAssignment) {
      return false;
    }

    for (const role of programAssignment.roles ?? []) {
      for (const permission of role.permissions ?? []) {
        requiredPermissions.delete(permission.name);
        if (requiredPermissions.size === 0) {
          return true;
        }
      }
    }

    return false;
  }

  public async getUserRoles(): Promise<UserRoleResponseDTO[]> {
    const userRoles = await this.userRoleRepository.find({
      relations: { permissions: true },
    });

    return userRoles.map((userRole) => this.getUserRoleResponse(userRole));
  }

  public async getProgramScopeIdsUserHasPermission(
    userId: number,
    permission: PermissionEnum,
  ): Promise<
    {
      programId: number;
      scope: string;
      accessGroups: AssignedAccessGroupResult[];
    }[]
  > {
    const user = await this.findUserProgramAssignmentsOrThrow(userId);
    const programIdScopeObjects: {
      programId: number;
      scope: string;
      accessGroups: AssignedAccessGroupResult[];
    }[] = [];
    for (const assignment of user.programAssignments) {
      for (const role of assignment.roles) {
        if (role.permissions.map((p) => p.name).includes(permission)) {
          const programIdScopeObject = {
            programId: assignment.programId,
            scope: assignment.scope,
            accessGroups: assignment.accessGroups.map(
              ({ accessGroupLevel, value }) => ({
                accessGroupLevelId: accessGroupLevel.id,
                programRegistrationAttributeId:
                  accessGroupLevel.programRegistrationAttributeId,
                value,
              }),
            ),
          };

          programIdScopeObjects.push(programIdScopeObject);
        }
      }
    }
    return programIdScopeObjects;
  }

  // TODO: REFACTOR: the Controller should throw the HTTP Status Code
  public async findUserProgramAssignmentsOrThrow(
    userId: number,
  ): Promise<UserEntity> {
    const user = await this.userRepository.findOne({
      where: { id: Equal(userId) },
      relations: {
        programAssignments: {
          program: true,
          roles: { permissions: true },
          accessGroups: { accessGroupLevel: true },
        },
      },
    });
    if (
      !user ||
      !user.programAssignments ||
      user.programAssignments.length === 0
    ) {
      const errors = 'User not found or no assigned programs';
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }
    return user;
  }

  private getUserRoleResponse(userRole: UserRoleEntity): UserRoleResponseDTO {
    const userRoleResponse: UserRoleResponseDTO = {
      id: userRole.id,
      role: userRole.role,
      label: userRole.label,
      description: userRole.description,
    };
    if (userRole.permissions) {
      userRoleResponse.permissions = userRole.permissions.map(
        (permission) => permission.name,
      );
    }
    return userRoleResponse;
  }

  public async addUserRole(
    userRoleData: CreateUserRoleDto,
  ): Promise<UserRoleResponseDTO> {
    if (this.isDefaultUserRoleName({ roleName: userRoleData.role })) {
      throw new HttpException(
        `Role name '${userRoleData.role}' is reserved for a default role`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const existingRole = await this.userRoleRepository.findOne({
      where: { role: Equal(userRoleData.role) },
    });
    if (existingRole) {
      throw new HttpException(
        `Role already exists: ${userRoleData.role}`,
        HttpStatus.CONFLICT,
      );
    }

    const userRoleEntity = new UserRoleEntity();
    userRoleEntity.role = userRoleData.role;
    userRoleEntity.label = userRoleData.label;
    userRoleEntity.description = userRoleData.description;
    const permissionEntities: PermissionEntity[] = [];
    for (const permission of userRoleData.permissions) {
      try {
        const permissionEntity =
          await this.permissionRepository.findOneByOrFail({
            name: permission,
          });
        permissionEntities.push(permissionEntity);
      } catch (e) {
        throw new HttpException(
          `Permission not valid: ${permission}`,
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    userRoleEntity.permissions = permissionEntities;

    const createdUserRole = await this.userRoleRepository.save(userRoleEntity);
    return this.getUserRoleResponse(createdUserRole);
  }

  public async updateUserRole(
    userRoleId: number,
    userRoleData: UpdateUserRoleDto,
  ): Promise<UserRoleResponseDTO> {
    const existingRole = await this.findRoleOrThrow(userRoleId);
    this.throwIfDefaultUserRole(existingRole);

    if (userRoleData.label) {
      existingRole.label = userRoleData.label;
    }

    if (userRoleData.description) {
      existingRole.description = userRoleData.description;
    }

    if (userRoleData.permissions) {
      const permissionEntities: PermissionEntity[] = [];
      for (const permission of userRoleData.permissions) {
        permissionEntities.push(
          await this.permissionRepository.findOneByOrFail({
            name: permission,
          }),
        );
      }
      existingRole.permissions = permissionEntities;
    }

    const savedUserRole = await this.userRoleRepository.save(existingRole);
    return this.getUserRoleResponse(savedUserRole);
  }

  public async deleteUserRole(
    userRoleId: number,
  ): Promise<UserRoleResponseDTO> {
    const existingRole = await this.findRoleOrThrow(userRoleId);
    this.throwIfDefaultUserRole(existingRole);
    const deletedUserRole = await this.userRoleRepository.remove(existingRole);
    return this.getUserRoleResponse(deletedUserRole);
  }

  private throwIfDefaultUserRole(userRole: UserRoleEntity): void {
    if (!this.isDefaultUserRoleName({ roleName: userRole.role })) {
      return;
    }
    throw new HttpException(
      `Role '${userRole.role}' is a default role and cannot be updated or deleted`,
      HttpStatus.BAD_REQUEST,
    );
  }

  private isDefaultUserRoleName({ roleName }: { roleName: string }): boolean {
    return Object.values<string>(DefaultUserRole).includes(roleName);
  }

  private async findRoleOrThrow(userRoleId: number): Promise<UserRoleEntity> {
    const existingRole = await this.userRoleRepository.findOneBy({
      id: userRoleId,
    });
    if (!existingRole) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return existingRole;
  }

  public async createUsers(createUsersDto: CreateUsersDto): Promise<void> {
    for (const user of createUsersDto.users) {
      const password = this.generateStrongPassword();

      const userEntity = await this.create({
        username: user.username,
        displayName: user.displayName,
        password,
        userType: UserType.aidWorker,
      });

      if (!userEntity.username) {
        throw new Error('username is missing');
      }

      if (env.USE_SSO_AZURE_ENTRA) {
        await this.userEmailsService.sendAccountCreatedForSSO({
          email: userEntity.username,
          recipientName: userEntity.displayName ?? DEFAULT_DISPLAY_NAME,
        });
      } else {
        await this.userEmailsService.sendAccountCreated({
          email: userEntity.username,
          recipientName: userEntity.displayName ?? DEFAULT_DISPLAY_NAME,
          password,
        });
      }
    }
  }

  public async createMachineUser({
    username,
    createdByUserId,
  }: CreateMachineUserParams): Promise<CreateMachineUserResult> {
    const { apiKey, hashedApiKey } = this.userApiKeysService.generateApiKey();
    const userEntity = await this.create({
      username,
      password: this.generateStrongPassword(),
      userType: UserType.machine,
      hashedApiKey,
    });
    this.azureLogService.trackEvent({
      name: MachineUserAuditEventName.created,
      properties: {
        userId: String(userEntity.id),
        createdByUserId: String(createdByUserId),
      },
    });

    return {
      id: userEntity.id,
      username: userEntity.username as string,
      apiKey,
    };
  }

  public async create({
    username,
    displayName,
    password,
    userType,
    isEntraUser = false,
    hashedApiKey,
  }: CreateUserParams): Promise<UserEntity> {
    username = username.toLowerCase();
    // check uniqueness of email
    const qb = this.userRepository
      .createQueryBuilder('user')
      .where('user.username = :username', { username });

    const user = await qb.getOne();

    if (user) {
      const errors = { username: `Username: '${username}' must be unique.` };
      throw new HttpException(
        { message: 'Input data validation failed', errors },
        HttpStatus.BAD_REQUEST,
      );
    }

    // create new user
    const newUser = new UserEntity();
    newUser.username = username;
    newUser.password = password;
    newUser.userType = userType;
    newUser.isEntraUser = isEntraUser;
    newUser.displayName = displayName || username.split('@')[0];
    if (hashedApiKey) {
      const userApiKey = new UserApiKeyEntity();
      userApiKey.apiKey = hashedApiKey;
      newUser.userApiKey = userApiKey;
    }
    return await this.userRepository.save(newUser);
  }

  public async updatePassword(dto: UpdateUserPasswordDto): Promise<UserRO> {
    const userEntity = await this.matchPassword(dto);

    if (!userEntity) {
      throw new HttpException(
        'Your password was incorrect.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const updated = userEntity;
    updated.salt = this.generateSalt();
    updated.password = this.hashPassword(dto.newPassword, updated.salt);
    await this.userRepository.save(updated);
    return await this.buildUserRO(updated);
  }

  public async updateUser(userData: UpdateUserDto): Promise<UserEntity> {
    const userEntity = await this.findById(userData.id);
    if (!userEntity) {
      throw new HttpException('User not found.', HttpStatus.NOT_FOUND);
    }
    for (const key of Object.keys(userData)) {
      userEntity[key] = userData[key];
    }

    return await this.userRepository.save(userEntity);
  }

  public async assignAidworkerToProgram(
    programId: number,
    userId: number,
    assignAidworkerToProgram: CreateProgramAssignmentDto,
  ): Promise<AssignmentResponseDTO> {
    const accessGroups =
      await this.userAccessGroupAssignmentsService.validateAndResolveAccessGroups(
        {
          programId,
          accessGroups: assignAidworkerToProgram.accessGroups,
        },
      );

    const user = await this.userRepository.findOne({
      where: { id: Equal(userId) },
      relations: {
        programAssignments: { program: true, roles: true },
      },
    });
    if (!user) {
      const errors = { User: `user with userId ${userId} not found` };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }
    const program = await this.programRepository.findOneBy({
      id: programId,
    });
    if (!program) {
      const errors = {
        Program: `program with programId ${programId} not found`,
      };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    const newRoles = await this.userRoleRepository.find({
      where: {
        role: In(assignAidworkerToProgram.roles),
      },
    });
    if (newRoles.length !== assignAidworkerToProgram.roles.length) {
      const errors = { Roles: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    const scope = assignAidworkerToProgram.scope
      ? assignAidworkerToProgram.scope.toLowerCase()
      : '';

    const response = new AssignmentResponseDTO();
    response.programId = programId;
    response.userId = userId;
    response.scope = scope;
    // if already assigned: add roles and scope to program assignment
    for (const programAssignment of user.programAssignments) {
      if (programAssignment.program.id === programId) {
        await this.checkApproverHasNoRestrictionsOrThrow({
          programAssignmentId: programAssignment.id,
          scope,
          accessGroups,
        });
        programAssignment.roles = newRoles;
        programAssignment.scope = scope;
        await this.assignmentRepository.save(programAssignment);
        await this.userAccessGroupAssignmentsService.replaceAccessGroups({
          programAidworkerAssignmentId: programAssignment.id,
          accessGroups,
        });
        response.roles = programAssignment.roles.map((role) =>
          this.getUserRoleResponse(role),
        );
        response.accessGroups =
          await this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment(
            { programAidworkerAssignmentId: programAssignment.id },
          );
        this.trackAssignmentChangeOfMachineUser({
          user,
          programId,
          action: MachineUserAssignmentAction.updated,
          assignment: response,
        });
        return response;
      }
    }

    // if not assigned to program: create new assignment
    const newAssignment = await this.assignmentRepository.save({
      user: { id: user.id },
      program: { id: program.id },
      roles: newRoles,
      scope,
    });
    await this.userAccessGroupAssignmentsService.replaceAccessGroups({
      programAidworkerAssignmentId: newAssignment.id,
      accessGroups,
    });
    response.roles = newRoles.map((role) => this.getUserRoleResponse(role));
    response.accessGroups =
      await this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment({
        programAidworkerAssignmentId: newAssignment.id,
      });
    this.trackAssignmentChangeOfMachineUser({
      user,
      programId,
      action: MachineUserAssignmentAction.assigned,
      assignment: response,
    });
    return response;
  }

  private trackAssignmentChangeOfMachineUser({
    user,
    programId,
    action,
    assignment,
  }: {
    user: UserEntity;
    programId: number;
    action: MachineUserAssignmentAction;
    assignment?: AssignmentResponseDTO;
  }): void {
    if (user.userType !== UserType.machine) {
      return;
    }

    this.azureLogService.trackEvent({
      name: MachineUserAuditEventName.assignmentChanged,
      properties: {
        userId: String(user.id),
        programId: String(programId),
        changedByUserId: String(this.request.user?.id),
        action,
        ...(assignment && {
          roles: assignment.roles.map(({ role }) => role).join(', '),
          scope: assignment.scope ?? '',
          accessGroups: JSON.stringify(assignment.accessGroups),
        }),
      },
    });
  }

  public async assignUsersToNewProgram({
    programId,
    creatingUserId,
  }: {
    programId: number;
    creatingUserId: number;
  }): Promise<void> {
    const adminUsers = await this.userRepository.find({
      where: { admin: Equal(true) },
    });
    const userIdsToAssign = new Set([
      ...adminUsers.map((adminUser) => adminUser.id),
      creatingUserId,
    ]);

    for (const userId of userIdsToAssign) {
      await this.assignAidworkerToProgram(programId, userId, {
        roles: [DefaultUserRole.ProgramAdmin],
        scope: undefined,
      });
    }
  }

  // Approvers approve payments of the whole program, so they cannot be restricted to a scope or to access groups
  private async checkApproverHasNoRestrictionsOrThrow({
    programAssignmentId,
    scope,
    accessGroups,
  }: {
    programAssignmentId: number;
    scope: string | undefined;
    accessGroups: AccessGroupLevelAssignment[] | undefined;
  }): Promise<void> {
    const restrictions: string[] = [];
    if (scope) {
      restrictions.push('scope');
    }
    if (accessGroups && accessGroups.length > 0) {
      restrictions.push('access groups');
    }
    if (restrictions.length === 0) {
      return;
    }

    const isApprover =
      await this.assignmentRepository.isApprover(programAssignmentId);
    if (!isApprover) {
      return;
    }

    throw new HttpException(
      `Cannot add ${restrictions.join(' and ')} to assignment because user is an approver for this program. Remove approver from program first (if intended) and retry.`,
      HttpStatus.BAD_REQUEST,
    );
  }

  public async deleteAidworkerRolesOrAssignment({
    programId,
    userId,
    roleNamesToDelete,
  }: {
    programId: number;
    userId: number;
    roleNamesToDelete?: DefaultUserRole[] | string[];
  }): Promise<AssignmentResponseDTO | void> {
    const user = await this.userRepository.findOne({
      where: { id: Equal(userId) },
      relations: {
        programAssignments: { program: true, roles: true },
      },
    });
    if (!user) {
      const errors = { User: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }
    const program = await this.programRepository.findOneBy({
      id: programId,
    });
    if (!program) {
      const errors = { Program: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    const rolesToDelete = await this.userRoleRepository.find({
      where: { role: In(roleNamesToDelete || []) },
    });
    if (
      roleNamesToDelete &&
      rolesToDelete.length !== roleNamesToDelete.length
    ) {
      const errors = { Roles: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    for (const programAssignment of user.programAssignments) {
      if (programAssignment.program.id === programId) {
        const rolesToKeep = programAssignment.roles.filter(
          (role) => !rolesToDelete.some((newRole) => newRole.id === role.id),
        );
        let resultRoles: UserRoleEntity[] = [];

        if (rolesToDelete.length === 0 || rolesToKeep.length === 0) {
          // If no roles to delete are passed OR no roles are left, delete the assignment
          await this.assignmentRepository.remove(programAssignment);
          this.trackAssignmentChangeOfMachineUser({
            user,
            programId,
            action: MachineUserAssignmentAction.removed,
          });
          return;
        } else if (rolesToKeep.length > 0) {
          // Keep only the roles that are not in the newRoles array
          programAssignment.roles = rolesToKeep;

          // Save the assignment with updated roles
          await this.assignmentRepository.save(programAssignment);
          resultRoles = rolesToKeep;
        }
        const response: AssignmentResponseDTO = {
          programId,
          userId,
          scope: programAssignment.scope,
          roles: resultRoles.map((role) => this.getUserRoleResponse(role)),
          accessGroups:
            await this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment(
              { programAidworkerAssignmentId: programAssignment.id },
            ),
        };
        this.trackAssignmentChangeOfMachineUser({
          user,
          programId,
          action: MachineUserAssignmentAction.updated,
          assignment: response,
        });
        return response;
      }
    }
    const errors = `User assignment for user id ${userId} to program ${programId} not found`;
    throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
  }

  public async delete({
    userId,
    deletedByUserId,
  }: DeleteUserParams): Promise<UserEntity> {
    const user = await this.userRepository.findOneOrFail({
      where: { id: Equal(userId) },
      relations: { programAssignments: { roles: true } },
    });

    await this.assignmentRepository.remove(user.programAssignments);
    await this.userApiKeysService.deleteApiKey({ userId });
    if (user.userType === UserType.machine) {
      this.azureLogService.trackEvent({
        name: MachineUserAuditEventName.apiKeyRevoked,
        properties: {
          userId: String(userId),
          revokedByUserId: String(deletedByUserId),
        },
      });
    }

    try {
      return await this.userRepository.remove(user);
    } catch (e) {
      if (isSameAsString(e.code, PostgresStatusCodes.FOREIGN_KEY_VIOLATION)) {
        throw new HttpException(
          'User cannot be removed because it is related to other entities for logging purposes',
          HttpStatus.CONFLICT,
        );
      }
      throw e;
    }
  }

  public async findById(id: number): Promise<UserEntity> {
    const user = await this.userRepository.findOne({
      where: { id: Equal(id) },
      relations: {
        programAssignments: { roles: true, accessGroups: true },
        registrations: true,
      },
    });

    if (!user) {
      const errors = { User: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    return user;
  }

  public async findUserAccessByUsernameOrThrow({
    username,
  }: {
    username: string;
  }) {
    const user = await this.getUserAccess({
      where: { username: Equal(username) },
    });

    if (!user) {
      const errors = { User: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    return user;
  }

  public async getUserAccessByApiKey({
    apiKey,
  }: {
    apiKey: string;
  }): Promise<UserAccess | null> {
    const userIdResult = await this.userApiKeysService.getUserIdByApiKey({
      apiKey,
    });
    if (!userIdResult) {
      return null;
    }

    return await this.getUserAccess({
      where: { id: Equal(userIdResult.userId) },
    });
  }

  private async getUserAccess({
    where,
  }: {
    where: FindOptionsWhere<UserEntity>;
  }) {
    return await this.userRepository.findOne({
      where,
      relations: {
        programAssignments: { accessGroups: { accessGroupLevel: true } },
      },
      select: {
        id: true,
        username: true,
        userType: true,
        admin: true,
        isOrganizationAdmin: true,
        isEntraUser: true,
        lastLogin: true,
        programAssignments: {
          id: true,
          programId: true,
          scope: true,
          accessGroups: {
            id: true,
            value: true,
            accessGroupLevel: {
              id: true,
              programRegistrationAttributeId: true,
            },
          },
        },
      },
    });
  }

  public async getUserRoByUsernameOrThrow(
    username: string,
    tokenExpiration?: number,
  ): Promise<UserRO> {
    const user = await this.userRepository.findOne({
      where: { username: Equal(username) },
      relations: {
        programAssignments: { roles: { permissions: true } },
      },
    });
    if (!user) {
      const errors = `User not found'`;
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    return await this.buildUserRO(user, tokenExpiration);
  }

  public generateJWT(user: UserEntity): string {
    const today = new Date();
    const exp = new Date(today);
    exp.setTime(today.getTime() + tokenExpirationHours * MS_PER_HOUR);

    const roles = {};
    if (user.programAssignments && user.programAssignments[0]) {
      for (const programAssignment of user.programAssignments) {
        const programRoles = programAssignment.roles.map((role) => role.role);
        roles[`${programAssignment.programId}`] = programRoles;
      }
    }

    const result = jwt.sign(
      {
        id: user.id,
        username: user.username,
        exp: exp.getTime() / 1000,
        admin: user.admin,
        isOrganizationAdmin: user.isOrganizationAdmin,
      },
      env.SECRETS_121_SERVICE_SECRET,
    );

    return result;
  }

  public getInterfaceKeyByHeader(): string {
    const originInterface = this.request.headers[INTERFACE_NAME_HEADER];
    switch (originInterface) {
      case InterfaceNames.portal:
        return CookieNames.portal;
      default:
        return CookieNames.general;
    }
  }

  public getCookieSecuritySettings(): {
    sameSite: 'Strict' | 'Lax' | 'None';
    secure: boolean;
    httpOnly: boolean;
  } {
    return {
      sameSite: IS_DEVELOPMENT ? 'Lax' : 'None',
      secure: !IS_DEVELOPMENT,
      httpOnly: true,
    };
  }

  public async buildUserRO(
    user: UserEntity,
    tokenExpiration?: number,
  ): Promise<UserRO> {
    const permissions = await this.buildPermissionsObject(user.id);

    const userData: UserData = {
      id: user.id,
      username: user.username ?? undefined,
      permissions,
      isAdmin: user.admin,
      isEntraUser: user.isEntraUser,
      lastLogin: user.lastLogin ?? undefined,
      displayName: user.displayName,
      isOrganizationAdmin: user.isOrganizationAdmin,
    };

    // For SSO-users, token expiration is handled by Azure
    if (!env.USE_SSO_AZURE_ENTRA && !user.isEntraUser && tokenExpiration) {
      userData.expires = new Date(tokenExpiration * 1_000);
    }

    return { user: userData };
  }

  private async buildPermissionsObject(userId: number): Promise<any> {
    const user = await this.userRepository.findOneOrFail({
      where: { id: Equal(userId) },
      relations: {
        programAssignments: {
          roles: { permissions: true },
          program: true,
        },
      },
    });

    const permissionsObject = {};
    if (user.programAssignments && user.programAssignments[0]) {
      for (const programAssignment of user.programAssignments) {
        let permissions: PermissionEnum[] = [];
        for (const role of programAssignment.roles) {
          const permissionNames = role.permissions.map((a) => a.name);
          permissions = [...new Set([...permissions, ...permissionNames])];
          permissionsObject[programAssignment.program.id] = permissions;
        }
      }
    }
    return permissionsObject;
  }

  private buildCookieByRequest(token: string): CookieSettingsDto {
    const tokenKey: string = this.getInterfaceKeyByHeader();
    const { sameSite, secure, httpOnly } = this.getCookieSecuritySettings();

    return {
      tokenKey,
      tokenValue: token,
      sameSite,
      secure,
      httpOnly,
      expires: new Date(Date.now() + tokenExpirationHours * MS_PER_HOUR),
    };
  }

  public async matchPassword(
    loginUserDto: LoginUserDto,
  ): Promise<UserEntity | null> {
    const username = loginUserDto.username.toLowerCase();
    const saltCheck = await this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.salt')
      .where({ username })
      .getOne();

    if (!saltCheck || saltCheck.userType !== UserType.aidWorker) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const userSalt = saltCheck.salt;

    const findOneOptions = {
      username,
      password: userSalt
        ? crypto
            .pbkdf2Sync(loginUserDto.password, userSalt, 1, 32, 'sha256')
            .toString('hex')
        : crypto.createHmac('sha256', loginUserDto.password).digest('hex'),
    };
    const userEntity = await this.userRepository
      .createQueryBuilder('user')
      .addSelect('password')
      .leftJoinAndSelect('user.programAssignments', 'assignment')
      .leftJoinAndSelect('assignment.program', 'program')
      .leftJoinAndSelect('assignment.roles', 'roles')
      .leftJoinAndSelect('roles.permissions', 'permissions')
      .where(findOneOptions)
      .getOne();

    return userEntity;
  }

  public async getUsers() {
    return await this.userRepository.find({
      select: {
        id: true,
        username: true,
        admin: true,
        active: true,
        lastLogin: true,
        displayName: true,
        isOrganizationAdmin: true,
      },
      where: {
        userType: Equal(UserType.aidWorker),
      },
    });
  }

  public async getUsersInProgram(
    programId: number,
  ): Promise<GetUserReponseDto[]> {
    const users = await this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoinAndSelect('assignment.roles', 'roles')
      .leftJoinAndSelect('assignment.user', 'user')
      .where('assignment.programId = :programId', { programId })
      .select([
        'user.id AS id',
        'user.username AS username',
        'user.admin AS admin',
        'user.active AS active',
        'user.lastLogin AS "lastLogin"',
        'assignment.id AS assignmentid',
        'ARRAY_AGG(roles.id) AS rolesId',
        'ARRAY_AGG(roles.role) AS role',
        'ARRAY_AGG(roles.label) AS label',
        'MAX(assignment.scope) AS scope',
      ])
      .groupBy('user.id')
      .addGroupBy('assignment.id')
      .getRawMany();
    const accessGroupsByAssignmentId =
      await this.userAccessGroupAssignmentsService.getAccessGroupsByAssignmentId(
        {
          programAidworkerAssignmentIds: users.map(
            ({ assignmentid }) => assignmentid,
          ),
        },
      );

    const result = users.map((user) => {
      const roles = user.rolesid.map((id, index) => ({
        id,
        role: user.role[index],
        label: user.label[index],
      }));
      const accessGroups =
        accessGroupsByAssignmentId.get(user.assignmentid) ?? [];

      return {
        id: user.id,
        username: user.username,
        admin: user.admin,
        active: user.active,
        lastLogin: user.lastLogin,
        roles,
        scope: user.scope,
        accessGroups,
        isEligiblePaymentApprover:
          user.scope === '' && accessGroups.length === 0,
      };
    });

    return result;
  }

  public async findUsersByName(
    username: string,
  ): Promise<FindUserReponseDto[]> {
    return await this.userRepository
      .createQueryBuilder('user')
      .where('user.username LIKE :username', { username: `%${username}%` })
      .leftJoin('user.programAssignments', 'assignment')
      .select([
        'user.id AS id',
        'user.username AS username',
        'ARRAY_AGG(assignment.programId) AS "assignedProgramIds"',
      ])
      .groupBy('user.id, user.username')
      .orderBy('user.username', 'ASC')
      .getRawMany();
  }

  public async getAidworkerProgramAssignment(
    programId: number,
    userId: number,
  ): Promise<AssignmentResponseDTO> {
    const assignment = await this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoinAndSelect('assignment.roles', 'roles')
      .where('assignment.programId = :programId', { programId })
      .andWhere('assignment.userId = :userId', { userId })
      .getOne();

    if (!assignment) {
      const errors = `User assignment for user id ${userId} to program ${programId} not found`;
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    return {
      programId,
      userId,
      scope: assignment.scope,
      roles: assignment.roles.map((role) => this.getUserRoleResponse(role)),
      accessGroups:
        await this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment(
          { programAidworkerAssignmentId: assignment.id },
        ),
    };
  }

  public async updateAidworkerProgramAssignment(
    programId: number,
    userId: number,
    assignAidworkerToProgram: UpdateProgramAssignmentDto,
  ): Promise<AssignmentResponseDTO> {
    const accessGroups =
      await this.userAccessGroupAssignmentsService.validateAndResolveAccessGroups(
        {
          programId,
          accessGroups: assignAidworkerToProgram.accessGroups,
        },
      );

    const user = await this.userRepository.findOne({
      where: { id: Equal(userId) },
      relations: {
        programAssignments: { program: true, roles: true },
      },
    });
    if (!user) {
      const errors = { User: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }
    const program = await this.programRepository.findOneBy({
      id: programId,
    });
    if (!program) {
      const errors = { Program: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    const rolesToAdd = assignAidworkerToProgram.rolesToAdd || [];
    const newRoles = await this.userRoleRepository.find({
      where: {
        role: In(rolesToAdd),
      },
    });
    if (newRoles.length !== rolesToAdd.length) {
      const errors = { Roles: ' not found' };
      throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
    }

    // if already assigned: add roles to program assignment
    for (const programAssignment of user.programAssignments) {
      if (programAssignment.program.id === programId) {
        await this.checkApproverHasNoRestrictionsOrThrow({
          programAssignmentId: programAssignment.id,
          scope: assignAidworkerToProgram.scope,
          accessGroups,
        });

        // Get the existing roles
        const existingRoles = programAssignment.roles;

        // Filter out roles that are already assigned
        const rolesToAdd = newRoles.filter(
          (newRole) =>
            !existingRoles.some(
              (existingRole) => existingRole.id === newRole.id,
            ),
        );

        // If there are roles to add, update the roles in the programAssignment
        programAssignment.roles = existingRoles.concat(rolesToAdd);
        programAssignment.scope = assignAidworkerToProgram.scope
          ? assignAidworkerToProgram.scope.toLowerCase()
          : '';

        // Save the updated programAssignment
        await this.assignmentRepository.save(programAssignment);
        await this.userAccessGroupAssignmentsService.replaceAccessGroups({
          programAidworkerAssignmentId: programAssignment.id,
          accessGroups,
        });

        const response: AssignmentResponseDTO = {
          programId,
          userId,
          scope: programAssignment.scope,
          roles: programAssignment.roles.map((role) =>
            this.getUserRoleResponse(role),
          ),
          accessGroups:
            await this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment(
              { programAidworkerAssignmentId: programAssignment.id },
            ),
        };
        this.trackAssignmentChangeOfMachineUser({
          user,
          programId,
          action: MachineUserAssignmentAction.updated,
          assignment: response,
        });
        return response;
      }
    }
    const errors = `User assignment for user id ${userId} to program ${programId} not found`;
    throw new HttpException({ errors }, HttpStatus.NOT_FOUND);
  }

  public async getUserScopeForProgram(
    userId: number,
    programId: number,
  ): Promise<string> {
    const user = await this.findById(userId);
    const assignment = user.programAssignments.find(
      (a) => a.programId === programId,
    );
    if (!assignment) {
      throw new HttpException(
        'User assignment not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return assignment.scope;
  }

  public async getUserAccessGroupsForProgram({
    userId,
    programId,
  }: {
    userId: number;
    programId: number;
  }): Promise<AssignedAccessGroupDto[]> {
    const user = await this.findById(userId);
    const assignment = user.programAssignments.find(
      (programAssignment) => programAssignment.programId === programId,
    );
    if (!assignment) {
      return [];
    }
    return this.userAccessGroupAssignmentsService.getAccessGroupsOfAssignment({
      programAidworkerAssignmentId: assignment.id,
    });
  }

  public getScopeForUser(
    user: Pick<UserAccess, 'programAssignments'>,
    programId: number,
  ): string {
    programId = Number(programId);
    const assignment = user.programAssignments.find(
      (programAssignment) => programAssignment.programId === programId,
    );
    const scope = assignment?.scope ? assignment.scope : '';
    return scope;
  }

  public async changePasswordWithoutCurrentPassword(
    changePasswordDto: changePasswordWithoutCurrentPasswordDto,
  ): Promise<void> {
    const user = await this.userRepository.findOne({
      where: { username: Equal(changePasswordDto.username) },
    });
    if (!user || !user.username) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    if (user.userType === UserType.machine) {
      throw new HttpException(
        'Machine users do not have a password',
        HttpStatus.BAD_REQUEST,
      );
    }
    user.salt = this.generateSalt();
    const password = this.generateStrongPassword();
    user.password = this.hashPassword(password, user.salt);
    await this.userRepository.save(user);

    await this.userEmailsService.sendPasswordReset({
      email: user.username,
      recipientName: user.displayName ?? DEFAULT_DISPLAY_NAME,
      password,
    });
  }

  private generateSalt(): string {
    return crypto.randomBytes(16).toString('hex');
  }

  private hashPassword(password: string, salt: string): string {
    return crypto.pbkdf2Sync(password, salt, 1, 32, 'sha256').toString('hex');
  }

  private generateStrongPassword(): string {
    if (IS_DEVELOPMENT && env.USERCONFIG_121_SERVICE_PASSWORD_TESTING) {
      return env.USERCONFIG_121_SERVICE_PASSWORD_TESTING;
    }
    return crypto.randomBytes(30).toString('base64').slice(0, 25);
  }
}

export type UserAccess = Awaited<
  ReturnType<UserService['findUserAccessByUsernameOrThrow']>
>;
