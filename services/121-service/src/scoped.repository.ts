import { Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import {
  DeleteResult,
  EntityMetadata,
  FindManyOptions,
  FindOneOptions,
  FindOptionsWhere,
  InsertResult,
  ObjectLiteral,
  RemoveOptions,
  Repository,
  SaveOptions,
  SelectQueryBuilder,
  UpdateResult,
} from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import { addAccessGroupFilter } from '@121-service/src/programs/access-group-levels/access-group-filter.helper';
import { RegistrationEntity } from '@121-service/src/registration/entities/registration.entity';
import {
  ScopedUserRequest,
  ScopedUserRequestWithUser,
} from '@121-service/src/shared/scoped-user-request';
import { FindReturnType } from '@121-service/src/shared/types/find-return.type';
import { addScopeFilter } from '@121-service/src/utils/scope/scope-filter.helper';

export class ScopedQueryBuilder<
  T extends ObjectLiteral,
> extends SelectQueryBuilder<T> {
  constructor(query: SelectQueryBuilder<T>) {
    super(query);
    // Copy other properties if needed
  }

  // Would be better if there was a way to give an error before runtime
  override where(): this {
    // The reason for this error is that you else overwrite the .where of the scoped repository
    const errorText =
      'ERROR: The .where method is not allowed for scope repositories. Use .andWhere instead.';
    console.log(errorText);
    throw new Error(errorText);
  }
}

type EntityRelations = Record<string, string[]>;
// Define here any entities that do have an INDIRECT relation to registration. There is an API-test that checks if this is exhaustive.
export const indirectRelationConfig: EntityRelations = {
  IntersolveVisaChildWalletEntity: [
    'intersolveVisaParentWallet',
    'intersolveVisaCustomer',
    'registration',
  ],
  IntersolveVisaWalletClosureEntity: [
    'intersolveVisaChildWallet',
    'intersolveVisaParentWallet',
    'intersolveVisaCustomer',
    'registration',
  ],
  IntersolveVisaParentWalletEntity: ['intersolveVisaCustomer', 'registration'],
  SafaricomTransferEntity: ['transaction', 'registration'],
  IntersolveVoucherEntity: ['image', 'registration'],
  NedbankVoucherEntity: ['transaction', 'registration'],
  OnafriqTransactionEntity: ['transaction', 'registration'],
  RegistrationEventAttributeEntity: ['event', 'registration'],
  CbeTransferEntity: ['transaction', 'registration'],
  TransactionEventEntity: ['transaction', 'registration'],
  LastTransactionEventEntity: ['transaction', 'registration'],
};

export function requestHasUser(
  req: ScopedUserRequest,
): req is ScopedUserRequestWithUser {
  return req?.user != undefined;
}

@Injectable({ scope: Scope.REQUEST })
export class ScopedRepository<T extends ObjectLiteral> extends Repository<T> {
  // Use for entities that have an INDIRECT relation to registration
  // Else the relation is found automatically in the constructor
  public relationArrayToRegistration: string[];

  constructor(
    @Inject(REQUEST) private request: ScopedUserRequest,
    private repository: Repository<T>,
  ) {
    if (repository instanceof ScopedRepository) {
      throw new Error(
        'Invalid repository type: ScopedRepository should not be passed to a ScopedRepository constructor.',
      );
    }

    super(repository.target, repository.manager, repository.queryRunner);
    if (indirectRelationConfig[this.repository.metadata.name]) {
      this.relationArrayToRegistration =
        indirectRelationConfig[this.repository.metadata.name];
    } else {
      this.relationArrayToRegistration = [];
      const directRelationToRegistration =
        this.findDirectRelationToRegistration(this.repository.metadata);
      if (directRelationToRegistration) {
        this.relationArrayToRegistration.push(directRelationToRegistration);
      }
    }
  }

  ////////////////////////////////////////////////////////////////
  // CUSTOM IMPLEMENTATION OF REPOSITORY METHODS ////////////////
  //////////////////////////////////////////////////////////////

  // Two overload signatures below (matching the global FindReturnType augmentation on Repository)
  // are required, else this override isn't structurally assignable to the merged base signature.
  public override async find(options?: FindManyOptions<T>): Promise<T[]>;
  public override async find<Options extends FindManyOptions<T>>(
    options?: Options,
  ): Promise<FindReturnType<T, Options['select'], Options['relations']>[]>;
  public override async find<Options extends FindManyOptions<T>>(
    options?: Options,
  ): Promise<FindReturnType<T, Options['select'], Options['relations']>[]> {
    if (!requestHasUser(this.request)) {
      return this.repository.find(options);
    }

    const scopedResult = await this.createFindQueryBuilder({
      options,
    }).getMany();

    return scopedResult as FindReturnType<
      T,
      Options['select'],
      Options['relations']
    >[];
  }

  public override async findAndCount(
    options?: FindManyOptions<T>,
  ): Promise<[T[], number]>;
  public override async findAndCount<Options extends FindManyOptions<T>>(
    options?: Options,
  ): Promise<
    [FindReturnType<T, Options['select'], Options['relations']>[], number]
  >;
  public override async findAndCount<Options extends FindManyOptions<T>>(
    options?: Options,
  ): Promise<
    [FindReturnType<T, Options['select'], Options['relations']>[], number]
  > {
    if (!requestHasUser(this.request)) {
      return this.repository.findAndCount(options); // Pass undefined directly if no scope
    }

    const [scopedResult, totalCount] = await this.createFindQueryBuilder({
      options,
    }).getManyAndCount();

    return [
      scopedResult as FindReturnType<
        T,
        Options['select'],
        Options['relations']
      >[],
      totalCount,
    ];
  }

  public override async findOne(options: FindOneOptions<T>): Promise<T | null>;
  public override async findOne<Options extends FindOneOptions<T>>(
    options: Options,
  ): Promise<FindReturnType<T, Options['select'], Options['relations']> | null>;
  public override async findOne<Options extends FindOneOptions<T>>(
    options: Options,
  ): Promise<FindReturnType<
    T,
    Options['select'],
    Options['relations']
  > | null> {
    this.throwIfNoSelectionConditions({ options });
    if (!requestHasUser(this.request)) {
      return this.repository.findOne(options);
    }

    const scopedResult = await this.createFindQueryBuilder({
      // Same single-row limit TypeORM's findOne applies when delegating
      options: { ...options, take: 1 },
    }).getOne();

    return scopedResult as FindReturnType<
      T,
      Options['select'],
      Options['relations']
    > | null;
  }

  public override async findOneOrFail(options: FindOneOptions<T>): Promise<T>;
  public override async findOneOrFail<Options extends FindOneOptions<T>>(
    options: Options,
  ): Promise<FindReturnType<T, Options['select'], Options['relations']>>;
  public override async findOneOrFail<Options extends FindOneOptions<T>>(
    options: Options,
  ): Promise<FindReturnType<T, Options['select'], Options['relations']>> {
    this.throwIfNoSelectionConditions({ options });
    if (!requestHasUser(this.request)) {
      return this.repository.findOneOrFail(options);
    }

    const scopedResult = await this.createFindQueryBuilder({
      // Same single-row limit TypeORM's findOneOrFail applies when delegating
      options: { ...options, take: 1 },
    }).getOneOrFail();

    return scopedResult as FindReturnType<
      T,
      Options['select'],
      Options['relations']
    >;
  }

  // Mirrors the guard of TypeORM's findOne, which the scoped query builder path would otherwise bypass: without conditions "one row" is an arbitrary in-scope row
  private throwIfNoSelectionConditions({
    options,
  }: {
    options: FindOneOptions<T>;
  }): void {
    if (options.where) {
      return;
    }

    throw new Error(
      'You must provide selection conditions in order to find a single row.',
    );
  }

  public override createQueryBuilder(
    queryBuilderAlias: string,
  ): ScopedQueryBuilder<T> {
    let qb = this.repository.createQueryBuilder(queryBuilderAlias);

    if (!requestHasUser(this.request)) {
      return new ScopedQueryBuilder(qb);
    }

    if (
      this.relationArrayToRegistration &&
      this.relationArrayToRegistration.length > 0
    ) {
      let joinProperty = queryBuilderAlias;
      for (const relation of this.relationArrayToRegistration) {
        const joinAlias = `scopedata${relation}`;
        qb = qb.leftJoin(`${joinProperty}.${relation}`, joinAlias);
        joinProperty = joinAlias;
      }

      qb = qb.leftJoin(`${joinProperty}.program`, 'scopedataprogramjoin');
      addScopeFilter({
        queryBuilder: qb,
        registrationAlias: joinProperty,
        programAlias: 'scopedataprogramjoin',
        scope: this.request.user.scope,
      });
      addAccessGroupFilter({
        queryBuilder: qb,
        registrationAlias: joinProperty,
        accessGroups: this.request.user.accessGroups,
      });
    }

    return new ScopedQueryBuilder(qb);
  }

  ////////////////////////////////////////////////////////////////
  // COPIED IMPLEMENTATION OF REPOSITORY METHODS ////////////////
  //////////////////////////////////////////////////////////////
  public override async save(
    entity: T,
    options: SaveOptions & { reload: false },
  ): Promise<T>;
  public override async save(entity: T, options?: SaveOptions): Promise<T>;
  public override async save(
    entities: T[],
    options: SaveOptions & { reload: false },
  ): Promise<T[]>;
  public override async save(
    entities: T[],
    options?: SaveOptions,
  ): Promise<T[]>;
  public override async save(
    entityOrEntities: T | T[],
    options?: SaveOptions,
  ): Promise<T | T[]> {
    return this.repository.save(entityOrEntities as any, options);
  }

  public override async insert(
    entityOrEntities: QueryDeepPartialEntity<T> | QueryDeepPartialEntity<T>[],
  ): Promise<InsertResult> {
    return this.repository.insert(entityOrEntities);
  }

  public override async remove(entity: T, options?: RemoveOptions): Promise<T>;
  public override async remove(
    entities: T[],
    options?: RemoveOptions,
  ): Promise<T[]>;
  public override async remove(
    entityOrEntities: T | T[],
    options?: RemoveOptions,
  ): Promise<T | T[]> {
    return this.repository.remove(entityOrEntities as any, options);
  }

  // I did not apply the scope to this method as it was never needed
  // To make this clear I added Unscoped to the name so it is alway a conscious decision
  public async deleteUnscoped(
    criteria:
      | FindOptionsWhere<T>
      | string
      | string[]
      | number
      | number[]
      | Date
      | Date[],
  ): Promise<DeleteResult> {
    // TODO: This is not scoped yet, for now is doesn't matter as
    // we don't use update anywhere yet in a way where it should be scoped
    // This is as risk though that someone uses this expecting it to be scoped
    return this.repository.delete(criteria);
  }

  // I did not apply the scope to this method as it was never needed
  // To make this clear I added Unscoped to the name so it is alway a conscious decision
  public async updateUnscoped(
    criteria:
      | string
      | string[]
      | number
      | number[]
      | Date
      | Date[]
      | FindOptionsWhere<T>,
    partialEntity: QueryDeepPartialEntity<T>,
  ): Promise<UpdateResult> {
    // TODO: This is not scoped yet, for now is doesn't matter as
    // we don't use update anywhere yet in a way where it should be scoped
    // This is as risk though that someone uses this expecting it to be scoped
    return this.repository.update(criteria, partialEntity);
  }

  ////////////////////////////////////////////////////////////////
  // PRIVATE METHODS TO ENABLE SCOPED QUERIES ///////////////////
  //////////////////////////////////////////////////////////////

  private createFindQueryBuilder({
    options,
  }: {
    options?: FindManyOptions<T>;
  }): ScopedQueryBuilder<T> {
    return this.createQueryBuilder(
      this.repository.metadata.name,
    ).setFindOptions(options ?? {});
  }

  private findDirectRelationToRegistration(
    metadata: EntityMetadata,
  ): string | undefined {
    // Gets the relations of the entity for which this repository is created
    if (!metadata?.relations) {
      return;
    }

    const relations = metadata.relations.map(
      (relation) => relation.propertyName,
    );
    for (const relation of relations) {
      const relationMetadata = metadata.findRelationWithPropertyPath(relation);
      if (
        relationMetadata?.type === RegistrationEntity ||
        relationMetadata?.inverseEntityMetadata?.target === RegistrationEntity
      ) {
        return relation;
      }
    }

    return undefined;
  }
}
