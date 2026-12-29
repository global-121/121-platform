import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Equal, Repository } from 'typeorm';

import { env } from '@121-service/src/env';
import { TwilioMode } from '@121-service/src/notifications/enum/twilio-mode.enum';
import { ProgramRegistrationAttributesService } from '@121-service/src/program-registration-attributes/program-registration-attributes.service';
import { AccessGroupLevelRepository } from '@121-service/src/programs/access-group-levels/access-group-level.repository';
import { AccessGroupLevelsService } from '@121-service/src/programs/access-group-levels/access-group-levels.service';
import {
  CreateProgramRegistrationAttributeDto,
  UpdateProgramRegistrationAttributesBatchDto,
} from '@121-service/src/programs/dto/program-registration-attribute.dto';
import { ProgramEntity } from '@121-service/src/programs/entities/program.entity';
import { ProgramRegistrationAttributeEntity } from '@121-service/src/programs/entities/program-registration-attribute.entity';
import { ProgramRegistrationAttribute } from '@121-service/src/programs/interfaces/program-registration-attribute.interface';
import { ProgramAidworkerAssignmentAccessGroupRepository } from '@121-service/src/programs/program-aidworker-assignments/program-aidworker-assignment-access-group.repository';
import { ProgramAttachmentAccessGroupRepository } from '@121-service/src/programs/program-attachments/program-attachment-access-group.repository';
import { RegistrationViewEntity } from '@121-service/src/registration/entities/registration-view.entity';
import {
  DefaultRegistrationDataAttributeNames,
  RegistrationAttributeTypes,
} from '@121-service/src/registration/enum/registration-attribute.enum';
import { RegistrationAttributeDataRepository } from '@121-service/src/registration/modules/registration-data/repositories/registration-attribute-data.repository';
import { generateMockCreateQueryBuilder } from '@121-service/src/utils/test-helpers/createQueryBuilderMock.helper';

jest.mock('@121-service/src/env', () => ({
  env: {
    ...jest.requireActual('@121-service/src/env').env,
    TWILIO_MODE: 'MOCK',
  },
}));

const mockEnv = env as unknown as { TWILIO_MODE: string };

describe('ProgramRegistrationAttributesService', () => {
  let programRegistrationAttributeRepository: Repository<ProgramRegistrationAttributeEntity>;
  let programRegistrationAttributesService: ProgramRegistrationAttributesService;
  let programAccessGroupLevelRepository: AccessGroupLevelRepository;
  let registrationAttributeDataRepository: RegistrationAttributeDataRepository;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- TypeORM method requires this
  const programRepositoryToken: string | Function =
    getRepositoryToken(ProgramEntity);
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- TypeORM method requires this
  const programRegistrationAttributeToken: string | Function =
    getRepositoryToken(ProgramRegistrationAttributeEntity);

  const createAttributeDto = (
    overrides: Partial<CreateProgramRegistrationAttributeDto> = {},
  ): CreateProgramRegistrationAttributeDto => {
    return {
      name: 'defaultAttribute',
      type: RegistrationAttributeTypes.text,
      label: { en: 'Default Attribute' },
      ...overrides,
    };
  };

  const createAttributeEntity = (
    overrides: Partial<ProgramRegistrationAttributeEntity> = {},
  ): ProgramRegistrationAttributeEntity => {
    const entity = new ProgramRegistrationAttributeEntity();
    entity.id = 1;
    entity.programId = 1;
    entity.name = 'defaultAttribute';
    entity.type = RegistrationAttributeTypes.text;
    entity.label = { en: 'Default Attribute' };
    entity.options = null;
    entity.scoring = {};
    entity.pattern = null;
    entity.editableInPortal = true;
    entity.includeInTransactionExport = false;
    entity.duplicateCheck = false;
    entity.placeholder = null;
    entity.isRequired = false;
    entity.showInPeopleAffectedTable = false;
    Object.assign(entity, overrides);
    return entity;
  };

  const mockProgramAccessGroupAttributeNames = (
    accessGroupRegistrationAttributeNames: string[],
  ) => {
    jest
      .spyOn(
        programAccessGroupLevelRepository,
        'getOrderedAttributeNamesByProgramId',
      )
      .mockResolvedValue(accessGroupRegistrationAttributeNames);
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProgramRegistrationAttributesService,
        AccessGroupLevelsService,
        {
          provide: RegistrationAttributeDataRepository,
          useValue: {
            getValuesInUse: jest.fn().mockResolvedValue(new Set()),
          },
        },
        {
          provide: AccessGroupLevelRepository,
          useValue: {
            getOrderedAttributeNamesByProgramId: jest
              .fn()
              .mockResolvedValue([]),
          },
        },
        {
          provide: ProgramAidworkerAssignmentAccessGroupRepository,
          useValue: {
            getAssignedAccessGroupLevelIds: jest
              .fn()
              .mockResolvedValue(new Set()),
          },
        },
        {
          provide: ProgramAttachmentAccessGroupRepository,
          useValue: {
            getAccessGroupLevelIdsInUse: jest.fn().mockResolvedValue(new Set()),
          },
        },
        {
          provide: DataSource,
          useValue: {},
        },
        {
          provide: programRegistrationAttributeToken,
          useClass: Repository,
        },
        {
          provide: programRepositoryToken,
          useClass: Repository,
        },
      ],
    }).compile();

    programRegistrationAttributesService =
      module.get<ProgramRegistrationAttributesService>(
        ProgramRegistrationAttributesService,
      );
    programRegistrationAttributeRepository = module.get<
      Repository<ProgramRegistrationAttributeEntity>
    >(programRegistrationAttributeToken);
    programAccessGroupLevelRepository = module.get<AccessGroupLevelRepository>(
      AccessGroupLevelRepository,
    );
    registrationAttributeDataRepository =
      module.get<RegistrationAttributeDataRepository>(
        RegistrationAttributeDataRepository,
      );

    // By default, no access groups are configured. Individual tests override this if needed.
    mockProgramAccessGroupAttributeNames([]);
  });

  describe('getAttributes', () => {
    it('should return only program registration attributes if includeProgramRegistrationAttributes === true and includeTemplateDefaultAttributes === false', async () => {
      const dbQueryResult = [
        {
          name: 'test name #1',
          type: 'text',
          label: 'label for test name #1',
        },
      ];
      const createQueryBuilder: any = generateMockCreateQueryBuilder(
        dbQueryResult,
        {
          useGetMany: true,
        },
      );

      jest
        .spyOn(programRegistrationAttributeRepository, 'createQueryBuilder')
        .mockImplementation(() => createQueryBuilder) as any;

      const result = await programRegistrationAttributesService.getAttributes({
        programId: 1,
        includeProgramRegistrationAttributes: true,
        includeTemplateDefaultAttributes: false,
      });

      const includeTemplateDefaultAttributes: (keyof RegistrationViewEntity)[] =
        [
          'paymentAmountMultiplier',
          'programFspConfigurationLabel',
          'programFspConfigurationLabel',
          'paymentCountRemaining',
        ];

      const resultPropertyNames = result.map((r) => r.name);

      expect(result).toBeDefined();
      // Test the mapping
      expect(result[0].label).toBe(dbQueryResult[0].label);
      expect(
        resultPropertyNames.every(
          (name) =>
            !includeTemplateDefaultAttributes.map(String).includes(name),
        ),
      ).toBe(true);
    });
  });

  describe('update registration attributes', () => {
    it('should create new attribute when none exist', async () => {
      // Arrange
      const programId = 1;
      const attributes = [
        createAttributeDto({ name: 'firstName', label: { en: 'First Name' } }),
      ];

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: attributes,
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].name).toBe('firstName');
      expect(savedEntities[0].programId).toBe(programId);
    });

    it('should update existing attributes', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        label: { en: 'Old Label' },
        isRequired: false,
        options: [{ option: 'a', label: { en: 'A' } }],
      });

      const updateDto = createAttributeDto({
        name: 'firstName',
        label: { en: 'Updated First Name' },
        isRequired: true,
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateDto],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].id).toBe(10); // Keeps original ID
      expect(savedEntities[0].name).toBe('firstName');
      expect(savedEntities[0].label).toEqual({ en: 'Updated First Name' });
      expect(savedEntities[0].isRequired).toBe(true);
      expect(savedEntities[0].options).toEqual([
        { option: 'a', label: { en: 'A' } },
      ]);
    });

    it('should keep an explicit type and update the inferred type when Kobo reports a different type on refresh', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        type: RegistrationAttributeTypes.numeric,
        label: { en: 'Old Label' },
        koboInferredType: RegistrationAttributeTypes.numeric,
      });

      const updateFromKobo: ProgramRegistrationAttribute = {
        name: 'firstName',
        type: null,
        koboInferredType: RegistrationAttributeTypes.text,
        label: { en: 'Updated First Name' },
      };

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateFromKobo],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].type).toBe(RegistrationAttributeTypes.numeric);
      expect(savedEntities[0].koboInferredType).toBe(
        RegistrationAttributeTypes.text,
      );
      // Proves the refresh still applied the other changes
      expect(savedEntities[0].label).toEqual({ en: 'Updated First Name' });
    });

    it('should take the type from Kobo when Kobo did not define the existing attribute before', async () => {
      // Arrange: the phoneNumber fallback (added for Twilio) exists before the first Kobo sync
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: DefaultRegistrationDataAttributeNames.phoneNumber,
        type: RegistrationAttributeTypes.tel,
        koboInferredType: null,
        koboLabel: null,
      });

      const updateFromKobo: ProgramRegistrationAttribute = {
        name: DefaultRegistrationDataAttributeNames.phoneNumber,
        type: null,
        koboInferredType: RegistrationAttributeTypes.text,
        koboLabel: { en: 'Phone number' },
      };

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateFromKobo],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].type).toBeNull();
      expect(savedEntities[0].koboInferredType).toBe(
        RegistrationAttributeTypes.text,
      );
      expect(savedEntities[0].koboLabel).toEqual({ en: 'Phone number' });
    });

    it('should follow the type from Kobo when an existing attribute has no explicit type', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'householdScore',
        type: null,
        koboInferredType: RegistrationAttributeTypes.numeric,
        koboLabel: null,
      });

      const updateFromKobo: ProgramRegistrationAttribute = {
        name: 'householdScore',
        type: null,
        koboInferredType: RegistrationAttributeTypes.text,
        koboLabel: { en: 'Household score' },
      };

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateFromKobo],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].type).toBeNull();
      expect(savedEntities[0].koboInferredType).toBe(
        RegistrationAttributeTypes.text,
      );
      expect(savedEntities[0].koboLabel).toEqual({ en: 'Household score' });
    });

    it('should update koboInferredType and koboLabel from Kobo when an existing attribute is refreshed', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'householdScore',
        koboInferredType: RegistrationAttributeTypes.numeric,
        koboLabel: { en: 'Old household score' },
      });

      const updateFromKobo: ProgramRegistrationAttribute = {
        name: 'householdScore',
        type: null,
        koboInferredType: RegistrationAttributeTypes.numeric,
        koboLabel: { en: 'Household score' },
      };

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateFromKobo],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].koboInferredType).toBe(
        RegistrationAttributeTypes.numeric,
      );
      expect(savedEntities[0].koboLabel).toEqual({ en: 'Household score' });
    });

    it('should take type and koboInferredType from Kobo when a new attribute is created', async () => {
      // Arrange
      const programId = 1;
      const newAttributeFromKobo: ProgramRegistrationAttribute = {
        name: 'householdScore',
        type: null,
        koboInferredType: RegistrationAttributeTypes.numeric,
        koboLabel: { en: 'Household score' },
      };

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [newAttributeFromKobo],
        },
      );

      // Assert
      const savedEntities = saveSpy.mock.calls[0][0];
      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0].type).toBeNull();
      expect(savedEntities[0].koboInferredType).toBe(
        RegistrationAttributeTypes.numeric,
      );
    });

    it('should not remove options missing from the update when the update does include options', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'dropdownAttribute',
        options: [
          { option: 'a', label: { en: 'A' } },
          { option: 'b', label: { en: 'B' } },
          { option: 'c', label: { en: 'C' } },
        ],
      });

      const updateDto = createAttributeDto({
        name: 'dropdownAttribute',
        options: [
          { option: 'b', label: { en: 'B' } },
          { option: 'd', label: { en: 'D' } },
        ],
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateDto],
        },
      );

      // Assert
      const savedOptions = saveSpy.mock.calls[0][0][0].options;
      expect(savedOptions).toHaveLength(4);
      expect(savedOptions).toEqual(
        expect.arrayContaining([
          { option: 'a', label: { en: 'A' } },
          { option: 'b', label: { en: 'B' } },
          { option: 'c', label: { en: 'C' } },
          { option: 'd', label: { en: 'D' } },
        ]),
      );
    });

    it("should replace an existing option's label when it is present in the update", async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'dropdownAttribute',
        options: [{ option: 'a', label: { en: 'Old A' } }],
      });

      const updateDto = createAttributeDto({
        name: 'dropdownAttribute',
        options: [{ option: 'a', label: { en: 'New A' } }],
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      await programRegistrationAttributesService.upsertProgramRegistrationAttributes(
        {
          programId,
          programRegistrationAttributes: [updateDto],
        },
      );

      // Assert
      const savedOptions = saveSpy.mock.calls[0][0][0].options;
      expect(savedOptions).toEqual([{ option: 'a', label: { en: 'New A' } }]);
    });
  });

  describe('deleteProgramRegistrationAttribute', () => {
    beforeEach(() => {
      mockEnv.TWILIO_MODE = TwilioMode.mock;
    });

    it('should scope lookup by both program id and attribute id before delete', async () => {
      // Arrange
      const programId = 1;
      const programRegistrationAttributeId = 99;
      const attributeEntity = createAttributeEntity({
        id: programRegistrationAttributeId,
        programId,
      });

      const findOneSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(attributeEntity);
      const removeSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'remove')
        .mockResolvedValue(attributeEntity);

      // Act
      const result =
        await programRegistrationAttributesService.deleteProgramRegistrationAttribute(
          programId,
          programRegistrationAttributeId,
        );

      // Assert
      expect(result).toEqual(attributeEntity);
      expect(findOneSpy).toHaveBeenCalledWith({
        where: {
          id: Equal(programRegistrationAttributeId),
          programId: Equal(programId),
        },
      });
      expect(removeSpy).toHaveBeenCalledWith(attributeEntity);
    });

    it('should throw not found when attribute does not exist in the given program', async () => {
      // Arrange
      const programId = 1;
      const programRegistrationAttributeId = 99;

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(null);

      // Act + Assert
      await expect(
        programRegistrationAttributesService.deleteProgramRegistrationAttribute(
          programId,
          programRegistrationAttributeId,
        ),
      ).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            errors: expect.stringContaining(
              `attribute with id: '${programRegistrationAttributeId}' not found for program '${programId}'`,
            ),
          }),
        }),
      );
    });

    it('should throw when deleting the phoneNumber attribute while Twilio is enabled', async () => {
      // Arrange
      mockEnv.TWILIO_MODE = TwilioMode.mock;
      const programId = 1;
      const programRegistrationAttributeId = 99;
      const attributeEntity = createAttributeEntity({
        id: programRegistrationAttributeId,
        programId,
        name: DefaultRegistrationDataAttributeNames.phoneNumber,
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(attributeEntity);
      const removeSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'remove')
        .mockResolvedValue(attributeEntity);

      // Act + Assert
      await expect(
        programRegistrationAttributesService.deleteProgramRegistrationAttribute(
          programId,
          programRegistrationAttributeId,
        ),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
      expect(removeSpy).not.toHaveBeenCalled();
    });

    it('should delete the phoneNumber attribute when Twilio is disabled', async () => {
      // Arrange
      mockEnv.TWILIO_MODE = TwilioMode.disabled;
      const programId = 1;
      const programRegistrationAttributeId = 99;
      const attributeEntity = createAttributeEntity({
        id: programRegistrationAttributeId,
        programId,
        name: DefaultRegistrationDataAttributeNames.phoneNumber,
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(attributeEntity);
      const removeSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'remove')
        .mockResolvedValue(attributeEntity);

      // Act
      const result =
        await programRegistrationAttributesService.deleteProgramRegistrationAttribute(
          programId,
          programRegistrationAttributeId,
        );

      // Assert
      expect(result).toEqual(attributeEntity);
      expect(removeSpy).toHaveBeenCalledWith(attributeEntity);
    });

    it('should throw when deleting an attribute used for access group configuration', async () => {
      // Arrange
      const programId = 1;
      const programRegistrationAttributeId = 99;
      const attributeEntity = createAttributeEntity({
        id: programRegistrationAttributeId,
        programId,
        name: 'region',
        type: RegistrationAttributeTypes.dropdown,
      });

      mockProgramAccessGroupAttributeNames(['region']);
      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(attributeEntity);
      const removeSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'remove')
        .mockResolvedValue(attributeEntity);

      // Act + Assert
      const promise =
        programRegistrationAttributesService.deleteProgramRegistrationAttribute(
          programId,
          programRegistrationAttributeId,
        );
      await expect(promise).rejects.toBeHttpExceptionWithStatus(
        HttpStatus.BAD_REQUEST,
      );
      await expect(promise).rejects.toThrow(
        `The 'region' attribute cannot be deleted while used for access group configuration.`,
      );
      expect(removeSpy).not.toHaveBeenCalled();
    });
  });

  describe('Updating a program registration attribute', () => {
    it('should not allow clearing the type when there is no inferred type to fall back on', async () => {
      // Arrange
      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(
          createAttributeEntity({ name: 'firstName', koboInferredType: null }),
        );

      // Act & Assert
      await expect(
        programRegistrationAttributesService.updateProgramRegistrationAttribute(
          {
            programId: 1,
            programRegistrationAttributeName: 'firstName',
            updateProgramRegistrationAttribute: { type: null },
          },
        ),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should set type as an explicit override without changing koboInferredType', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        type: null,
        koboInferredType: RegistrationAttributeTypes.text,
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(existingEntity);
      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entity: any) => entity);

      // Act
      await programRegistrationAttributesService.updateProgramRegistrationAttribute(
        {
          programId,
          programRegistrationAttributeName: 'firstName',
          updateProgramRegistrationAttribute: {
            type: RegistrationAttributeTypes.numeric,
          },
        },
      );

      // Assert
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: RegistrationAttributeTypes.numeric,
          koboInferredType: RegistrationAttributeTypes.text,
        }),
      );
    });

    it('should delete an explicit type override', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        type: RegistrationAttributeTypes.numeric,
        koboInferredType: RegistrationAttributeTypes.text,
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(existingEntity);
      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entity: any) => entity);

      // Act
      await programRegistrationAttributesService.updateProgramRegistrationAttribute(
        {
          programId,
          programRegistrationAttributeName: 'firstName',
          updateProgramRegistrationAttribute: {
            type: null,
          },
        },
      );

      // Assert
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: null,
          koboInferredType: RegistrationAttributeTypes.text,
        }),
      );
    });

    it('should update the attribute when the change is allowed', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        label: { en: 'Old Label' },
      });

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(existingEntity);
      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entity: any) => entity);

      // Act
      const result =
        await programRegistrationAttributesService.updateProgramRegistrationAttribute(
          {
            programId,
            programRegistrationAttributeName: 'firstName',
            updateProgramRegistrationAttribute: {
              label: { en: 'New Label' },
            },
          },
        );

      // Assert
      expect(result.label).toEqual({ en: 'New Label' });
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ label: { en: 'New Label' } }),
      );
    });

    it('should throw not found when the attribute does not exist', async () => {
      // Arrange
      const programId = 1;

      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(null);

      // Act + Assert
      await expect(
        programRegistrationAttributesService.updateProgramRegistrationAttribute(
          {
            programId,
            programRegistrationAttributeName: 'nonExistent',
            updateProgramRegistrationAttribute: {
              label: { en: 'New Label' },
            },
          },
        ),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.NOT_FOUND);
    });

    it('should throw when changing the type of an attribute used for access group configuration', async () => {
      // Arrange
      const programId = 1;
      const existingEntity = createAttributeEntity({
        id: 10,
        name: 'region',
        type: RegistrationAttributeTypes.dropdown,
      });

      mockProgramAccessGroupAttributeNames(['region']);
      jest
        .spyOn(programRegistrationAttributeRepository, 'findOne')
        .mockResolvedValue(existingEntity);
      const saveSpy = jest.spyOn(
        programRegistrationAttributeRepository,
        'save',
      );

      // Act + Assert
      const promise =
        programRegistrationAttributesService.updateProgramRegistrationAttribute(
          {
            programId,
            programRegistrationAttributeName: 'region',
            updateProgramRegistrationAttribute: {
              type: RegistrationAttributeTypes.text,
            },
          },
        );
      await expect(promise).rejects.toBeHttpExceptionWithStatus(
        HttpStatus.BAD_REQUEST,
      );
      await expect(promise).rejects.toThrow(
        `The 'region' attribute's type cannot be changed while used for access group configuration.`,
      );
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe('update registration attributes in batch', () => {
    const programId = 1;

    const makeExistingAttributes = () => {
      const existingFirstNameEntity = createAttributeEntity({
        id: 10,
        name: 'firstName',
        label: { en: 'Old First Name Label' },
        isRequired: false,
      });
      const existingLastNameEntity = createAttributeEntity({
        id: 11,
        name: 'lastName',
        label: { en: 'Old Last Name Label' },
        isRequired: false,
      });

      return { existingFirstNameEntity, existingLastNameEntity };
    };

    it('should update attributes and return updated entities', async () => {
      // Arrange
      const { existingFirstNameEntity, existingLastNameEntity } =
        makeExistingAttributes();

      const attributesToUpdate: UpdateProgramRegistrationAttributesBatchDto[] =
        [
          {
            programRegistrationAttributeName: 'firstName',
            updateProgramRegistrationAttribute: {
              label: { en: 'New First Name Label' },
            },
          },
          {
            programRegistrationAttributeName: 'lastName',
            updateProgramRegistrationAttribute: {
              label: { en: 'New Last Name Label' },
            },
          },
        ];

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingFirstNameEntity, existingLastNameEntity]);

      const saveSpy = jest
        .spyOn(programRegistrationAttributeRepository, 'save')
        .mockImplementation(async (entities: any) => entities);

      // Act
      const result =
        await programRegistrationAttributesService.updateBatchProgramRegistrationAttributes(
          {
            programId,
            attributesToUpdate,
          },
        );

      // Assert
      expect(result).toHaveLength(2);
      expect(result).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'firstName',
            label: { en: 'New First Name Label' },
          }),
          expect.objectContaining({
            name: 'lastName',
            label: { en: 'New Last Name Label' },
          }),
        ]),
      );
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    it('should return not found when updating a non existing attribute', async () => {
      // Arrange
      const { existingFirstNameEntity, existingLastNameEntity } =
        makeExistingAttributes();

      const attributesToUpdate: UpdateProgramRegistrationAttributesBatchDto[] =
        [
          {
            programRegistrationAttributeName: 'familyName',
            updateProgramRegistrationAttribute: {
              label: { en: 'New Family Name Label' },
            },
          },
          {
            programRegistrationAttributeName: 'lastName',
            updateProgramRegistrationAttribute: {
              label: { en: 'New Last Name Label' },
            },
          },
        ];

      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingFirstNameEntity, existingLastNameEntity]);

      // Act + Assert
      await expect(
        programRegistrationAttributesService.updateBatchProgramRegistrationAttributes(
          {
            programId,
            attributesToUpdate,
          },
        ),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.NOT_FOUND);
    });

    it('should throw when a batch update tries to remove an option used for access group configuration', async () => {
      // Arrange
      const existingRegionEntity = createAttributeEntity({
        id: 12,
        name: 'region',
        type: RegistrationAttributeTypes.dropdown,
        options: [
          { option: 'utrecht', label: { en: 'Utrecht' } },
          { option: 'zuidholland', label: { en: 'Zuid-Holland' } },
        ],
      });

      const attributesToUpdate: UpdateProgramRegistrationAttributesBatchDto[] =
        [
          {
            programRegistrationAttributeName: 'region',
            updateProgramRegistrationAttribute: {
              options: [{ option: 'utrecht', label: { en: 'Utrecht' } }],
            },
          },
        ];

      mockProgramAccessGroupAttributeNames(['region']);
      jest
        .spyOn(programRegistrationAttributeRepository, 'find')
        .mockResolvedValue([existingRegionEntity]);
      jest
        .spyOn(registrationAttributeDataRepository, 'getValuesInUse')
        .mockResolvedValue(new Set(['zuidholland']));
      const saveSpy = jest.spyOn(
        programRegistrationAttributeRepository,
        'save',
      );

      // Act + Assert
      const promise =
        programRegistrationAttributesService.updateBatchProgramRegistrationAttributes(
          {
            programId,
            attributesToUpdate,
          },
        );
      await expect(promise).rejects.toBeHttpExceptionWithStatus(
        HttpStatus.BAD_REQUEST,
      );
      await expect(promise).rejects.toThrow(
        `The 'region' attribute's option(s) 'zuidholland' cannot be removed while used for access group configuration.`,
      );
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe('Applying the phoneNumber attribute fallback', () => {
    beforeEach(() => {
      mockEnv.TWILIO_MODE = TwilioMode.mock;
    });

    it('adds a non-required phoneNumber attribute when it is missing and Twilio is enabled', async () => {
      // Act
      const result =
        await programRegistrationAttributesService.applyProgramRegistrationAttributesFallbackIfNecessary(
          {
            attributesData: [createAttributeDto({ name: 'firstName' })],
            namingConventionData: [],
          },
        );

      // Assert
      const phoneNumberAttribute = result.find(
        (attr) =>
          attr.name === DefaultRegistrationDataAttributeNames.phoneNumber,
      );
      expect(phoneNumberAttribute).toBeDefined();
      expect(phoneNumberAttribute?.isRequired).toBe(false);
      expect(phoneNumberAttribute?.type).toBe(RegistrationAttributeTypes.tel);
    });

    it('does not duplicate the phoneNumber attribute when it is already present', async () => {
      // Act
      const result =
        await programRegistrationAttributesService.applyProgramRegistrationAttributesFallbackIfNecessary(
          {
            attributesData: [
              createAttributeDto({
                name: DefaultRegistrationDataAttributeNames.phoneNumber,
              }),
            ],
            namingConventionData: [],
          },
        );

      // Assert
      expect(
        result.filter(
          (attr) =>
            attr.name === DefaultRegistrationDataAttributeNames.phoneNumber,
        ),
      ).toHaveLength(1);
    });

    it('does not add a phoneNumber attribute when Twilio is disabled', async () => {
      // Arrange
      mockEnv.TWILIO_MODE = TwilioMode.disabled;

      // Act
      const result =
        await programRegistrationAttributesService.applyProgramRegistrationAttributesFallbackIfNecessary(
          {
            attributesData: [createAttributeDto({ name: 'firstName' })],
            namingConventionData: [],
          },
        );

      // Assert
      expect(
        result.find(
          (attr) =>
            attr.name === DefaultRegistrationDataAttributeNames.phoneNumber,
        ),
      ).toBeUndefined();
    });
  });
});
