import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import crypto from 'node:crypto';
import { DataSource, Equal } from 'typeorm';

import { ORMConfig } from '@121-service/src/ormconfig';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { UserEntity } from '@121-service/src/user/entities/user.entity';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import {
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';

describe('/ Machine users', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let accessToken: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...ORMConfig,
          entities: ['src/**/*.entity.ts'],
          subscribers: [],
        }),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);
  });

  beforeEach(async () => {
    await resetDB({ seedScript: SeedScript.testMultiple });
    accessToken = await getAccessToken();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('creates a machine user and stores only the hash of the returned API key', async () => {
    // Act
    const response = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [accessToken])
      .send({ username: 'espo-connector' });

    // Assert
    expect(response.status).toBe(HttpStatus.CREATED);
    const { id, apiKey } = response.body;
    const user = await dataSource.getRepository(UserEntity).findOneOrFail({
      where: { id: Equal(id) },
      relations: { userApiKey: true },
    });
    expect(user.userType).toBe(UserType.machine);
    expect(user.userApiKey?.apiKey).toBe(
      crypto.createHash('sha256').update(apiKey).digest('hex'),
    );
  });
});
