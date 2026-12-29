import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AccessGroupLevelEntity } from '@121-service/src/programs/access-group-levels/access-group-level.entity';
import { AccessGroupLevelRepository } from '@121-service/src/programs/access-group-levels/access-group-level.repository';
import { AccessGroupLevelsService } from '@121-service/src/programs/access-group-levels/access-group-levels.service';
import { MAX_ACCESS_GROUP_LEVELS } from '@121-service/src/programs/access-group-levels/const/max-access-group-levels.const';
import { ProgramRegistrationAttributeEntity } from '@121-service/src/programs/entities/program-registration-attribute.entity';
import { ProgramAidworkerAssignmentAccessGroupRepository } from '@121-service/src/programs/program-aidworker-assignments/program-aidworker-assignment-access-group.repository';
import { ProgramAttachmentAccessGroupRepository } from '@121-service/src/programs/program-attachments/program-attachment-access-group.repository';
import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';
import { RegistrationAttributeDataRepository } from '@121-service/src/registration/modules/registration-data/repositories/registration-attribute-data.repository';

describe('AccessGroupLevelsService', () => {
  let service: AccessGroupLevelsService;
  let registrationAttributeDataRepository: RegistrationAttributeDataRepository;
  let accessGroupLevelRepository: {
    find: jest.Mock;
    applyLevelChanges: jest.Mock;
    getOrderedAttributeNamesByProgramId: jest.Mock;
    getOrderedAttributesByProgramId: jest.Mock;
  };
  let assignmentAccessGroupRepository: {
    getAssignedAccessGroupLevelIds: jest.Mock;
  };

  const programId = 1;

  const regionAttribute = { id: 1, name: 'region' };
  const districtAttribute = { id: 2, name: 'district' };
  const wardAttribute = { id: 3, name: 'ward' };

  const createAttributeNames = ({ count }: { count: number }): string[] =>
    Array.from({ length: count }, (_, index) => `attribute${index}`);

  const createAccessGroupLevel = ({
    id,
    level,
    programRegistrationAttributeId,
  }: {
    id: number;
    level: number;
    programRegistrationAttributeId: number;
  }): AccessGroupLevelEntity => {
    const entity = new AccessGroupLevelEntity();
    entity.id = id;
    entity.programId = programId;
    entity.level = level;
    entity.programRegistrationAttributeId = programRegistrationAttributeId;
    return entity;
  };

  const createAttributeEntity = (
    overrides: Partial<ProgramRegistrationAttributeEntity> = {},
  ): ProgramRegistrationAttributeEntity => {
    const entity = new ProgramRegistrationAttributeEntity();
    entity.id = 1;
    entity.programId = programId;
    entity.name = 'defaultAttribute';
    entity.type = RegistrationAttributeTypes.dropdown;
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

  // The level id is derived from the attribute id, so the tests can refer to levels by their attribute
  const toLevelId = (attributeId: number): number => attributeId + 100;

  const createExistingLevels = ({
    attributes,
  }: {
    attributes: { id: number; name: string }[];
  }): AccessGroupLevelEntity[] =>
    attributes.map((attribute, level) => {
      const entity = createAccessGroupLevel({
        id: toLevelId(attribute.id),
        level,
        programRegistrationAttributeId: attribute.id,
      });
      entity.programRegistrationAttribute = createAttributeEntity(attribute);
      return entity;
    });

  beforeEach(async () => {
    accessGroupLevelRepository = {
      find: jest.fn().mockResolvedValue([]),
      applyLevelChanges: jest.fn().mockResolvedValue(undefined),
      getOrderedAttributeNamesByProgramId: jest.fn().mockResolvedValue([]),
      getOrderedAttributesByProgramId: jest.fn().mockResolvedValue([]),
    };
    assignmentAccessGroupRepository = {
      getAssignedAccessGroupLevelIds: jest.fn().mockResolvedValue(new Set()),
    };
    const mockRegistrationAttributeDataRepository = {
      getValuesInUse: jest.fn().mockResolvedValue(new Set()),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccessGroupLevelsService,
        {
          provide: AccessGroupLevelRepository,
          useValue: accessGroupLevelRepository,
        },
        {
          provide: RegistrationAttributeDataRepository,
          useValue: mockRegistrationAttributeDataRepository,
        },
        {
          provide: ProgramAidworkerAssignmentAccessGroupRepository,
          useValue: assignmentAccessGroupRepository,
        },
        {
          provide: ProgramAttachmentAccessGroupRepository,
          useValue: {
            getAccessGroupLevelIdsInUse: jest.fn().mockResolvedValue(new Set()),
          },
        },
      ],
    }).compile();

    service = module.get<AccessGroupLevelsService>(AccessGroupLevelsService);
    registrationAttributeDataRepository =
      module.get<RegistrationAttributeDataRepository>(
        RegistrationAttributeDataRepository,
      );
  });

  describe('updateAccessGroupLevels', () => {
    it('should validate the names, store the levels with the matching attribute ids and return the validated names', async () => {
      // Arrange
      const activeRegistrationAttributes = [
        createAttributeEntity({ id: 1, name: 'region' }),
        createAttributeEntity({ id: 2, name: 'district' }),
      ];

      // Act
      const result = await service.updateAccessGroupLevels({
        programId,
        activeRegistrationAttributes,
        accessGroupRegistrationAttributeNames: ['region', 'district'],
      });

      // Assert
      expect(accessGroupLevelRepository.applyLevelChanges).toHaveBeenCalledWith(
        {
          levelIdsToRemove: [],
          levelsToCreate: [
            { programId, programRegistrationAttributeId: 1, level: 0 },
            { programId, programRegistrationAttributeId: 2, level: 1 },
          ],
        },
      );
      expect(result).toEqual(['region', 'district']);
    });

    it('should clear the levels when the selection is empty', async () => {
      // Arrange
      const existingLevels = [
        createAccessGroupLevel({
          id: 10,
          level: 0,
          programRegistrationAttributeId: 1,
        }),
        createAccessGroupLevel({
          id: 11,
          level: 1,
          programRegistrationAttributeId: 2,
        }),
      ];
      accessGroupLevelRepository.find.mockResolvedValue(existingLevels);

      // Act
      const result = await service.updateAccessGroupLevels({
        programId,
        activeRegistrationAttributes: [],
        accessGroupRegistrationAttributeNames: [],
      });

      // Assert
      expect(accessGroupLevelRepository.applyLevelChanges).toHaveBeenCalledWith(
        {
          levelIdsToRemove: existingLevels.map(({ id }) => id),
          levelsToCreate: [],
        },
      );
      expect(result).toEqual([]);
    });

    it('should propagate an error when the level changes cannot be saved', async () => {
      // Arrange
      const persistenceError = new Error('Saving the level changes failed');
      accessGroupLevelRepository.applyLevelChanges.mockRejectedValue(
        persistenceError,
      );

      // Act & Assert
      await expect(
        service.updateAccessGroupLevels({
          programId,
          activeRegistrationAttributes: [
            createAttributeEntity({ id: 1, name: 'region' }),
          ],
          accessGroupRegistrationAttributeNames: ['region'],
        }),
      ).rejects.toThrow(persistenceError);
    });

    describe('keeping existing levels', () => {
      const activeRegistrationAttributes = [
        createAttributeEntity({ id: 1, name: 'region' }),
        createAttributeEntity({ id: 2, name: 'district' }),
      ];
      const regionLevel = createAccessGroupLevel({
        id: 10,
        level: 0,
        programRegistrationAttributeId: 1,
      });
      const districtLevel = createAccessGroupLevel({
        id: 11,
        level: 1,
        programRegistrationAttributeId: 2,
      });

      it('should keep the levels when the same attributes are sent in the same order', async () => {
        // Arrange
        accessGroupLevelRepository.find.mockResolvedValue([
          regionLevel,
          districtLevel,
        ]);

        // Act
        await service.updateAccessGroupLevels({
          programId,
          activeRegistrationAttributes,
          accessGroupRegistrationAttributeNames: ['region', 'district'],
        });

        // Assert
        expect(
          accessGroupLevelRepository.applyLevelChanges,
        ).toHaveBeenCalledWith({
          levelIdsToRemove: [],
          levelsToCreate: [],
        });
      });

      it('should recreate the levels that change position', async () => {
        // Arrange
        accessGroupLevelRepository.find.mockResolvedValue([
          regionLevel,
          districtLevel,
        ]);

        // Act
        await service.updateAccessGroupLevels({
          programId,
          activeRegistrationAttributes,
          accessGroupRegistrationAttributeNames: ['district', 'region'],
        });

        // Assert
        expect(
          accessGroupLevelRepository.applyLevelChanges,
        ).toHaveBeenCalledWith({
          levelIdsToRemove: [regionLevel.id, districtLevel.id],
          levelsToCreate: [
            { programId, programRegistrationAttributeId: 2, level: 0 },
            { programId, programRegistrationAttributeId: 1, level: 1 },
          ],
        });
      });

      it('should only add the new level when a lower level is appended', async () => {
        // Arrange
        accessGroupLevelRepository.find.mockResolvedValue([regionLevel]);

        // Act
        await service.updateAccessGroupLevels({
          programId,
          activeRegistrationAttributes,
          accessGroupRegistrationAttributeNames: ['region', 'district'],
        });

        // Assert
        expect(
          accessGroupLevelRepository.applyLevelChanges,
        ).toHaveBeenCalledWith({
          levelIdsToRemove: [],
          levelsToCreate: [
            { programId, programRegistrationAttributeId: 2, level: 1 },
          ],
        });
      });
    });

    it.each([
      { change: 'replaced', selectedNames: ['region', 'ward'] },
      { change: 'removed', selectedNames: ['region'] },
      { change: 'cleared', selectedNames: [] },
    ])(
      'should throw an error naming the assigned level when it is $change',
      async ({ selectedNames }) => {
        // Arrange
        accessGroupLevelRepository.find.mockResolvedValue(
          createExistingLevels({
            attributes: [regionAttribute, districtAttribute],
          }),
        );
        assignmentAccessGroupRepository.getAssignedAccessGroupLevelIds.mockResolvedValue(
          new Set([toLevelId(districtAttribute.id)]),
        );
        const activeRegistrationAttributes = [
          createAttributeEntity(regionAttribute),
          createAttributeEntity(wardAttribute),
        ];

        // Act & Assert
        await expect(
          service.updateAccessGroupLevels({
            programId,
            activeRegistrationAttributes,
            accessGroupRegistrationAttributeNames: selectedNames,
          }),
        ).rejects.toThrow(
          `Access group level 'district' cannot be moved or removed because it is assigned to users in program ${programId}. Remove this access group from the users first.`,
        );
        expect(
          accessGroupLevelRepository.applyLevelChanges,
        ).not.toHaveBeenCalled();
      },
    );

    it('should throw an error when levels that are assigned to users are reordered', async () => {
      // Arrange
      accessGroupLevelRepository.find.mockResolvedValue(
        createExistingLevels({
          attributes: [regionAttribute, districtAttribute],
        }),
      );
      assignmentAccessGroupRepository.getAssignedAccessGroupLevelIds.mockResolvedValue(
        new Set([toLevelId(regionAttribute.id)]),
      );
      const activeRegistrationAttributes = [
        createAttributeEntity(regionAttribute),
        createAttributeEntity(districtAttribute),
      ];

      // Act & Assert
      await expect(
        service.updateAccessGroupLevels({
          programId,
          activeRegistrationAttributes,
          accessGroupRegistrationAttributeNames: ['district', 'region'],
        }),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
      expect(
        accessGroupLevelRepository.applyLevelChanges,
      ).not.toHaveBeenCalled();
    });

    it('should allow removing a lower level that is not assigned to users while a higher level is', async () => {
      // Arrange
      const existingLevels = createExistingLevels({
        attributes: [regionAttribute, districtAttribute, wardAttribute],
      });
      accessGroupLevelRepository.find.mockResolvedValue(existingLevels);
      assignmentAccessGroupRepository.getAssignedAccessGroupLevelIds.mockImplementation(
        async ({ accessGroupLevelIds }: { accessGroupLevelIds: number[] }) =>
          new Set(
            accessGroupLevelIds.filter(
              (id) => id === toLevelId(regionAttribute.id),
            ),
          ),
      );
      const activeRegistrationAttributes = [
        createAttributeEntity(regionAttribute),
        createAttributeEntity(districtAttribute),
      ];

      // Act
      await service.updateAccessGroupLevels({
        programId,
        activeRegistrationAttributes,
        accessGroupRegistrationAttributeNames: ['region', 'district'],
      });

      // Assert
      expect(accessGroupLevelRepository.applyLevelChanges).toHaveBeenCalledWith(
        {
          levelIdsToRemove: [existingLevels[2].id],
          levelsToCreate: [],
        },
      );
    });

    it('should allow adding a lower level while the existing levels are assigned to users', async () => {
      // Arrange
      accessGroupLevelRepository.find.mockResolvedValue(
        createExistingLevels({ attributes: [regionAttribute] }),
      );
      assignmentAccessGroupRepository.getAssignedAccessGroupLevelIds.mockImplementation(
        async ({ accessGroupLevelIds }: { accessGroupLevelIds: number[] }) =>
          new Set(accessGroupLevelIds),
      );
      const activeRegistrationAttributes = [
        createAttributeEntity(regionAttribute),
        createAttributeEntity(districtAttribute),
      ];

      // Act
      await service.updateAccessGroupLevels({
        programId,
        activeRegistrationAttributes,
        accessGroupRegistrationAttributeNames: ['region', 'district'],
      });

      // Assert
      expect(accessGroupLevelRepository.applyLevelChanges).toHaveBeenCalledWith(
        {
          levelIdsToRemove: [],
          levelsToCreate: [
            {
              programId,
              programRegistrationAttributeId: districtAttribute.id,
              level: 1,
            },
          ],
        },
      );
    });
  });

  describe('Retrieving the configured access group registration attribute names', () => {
    it('should return the names in the order stored by the repository', async () => {
      // Arrange
      accessGroupLevelRepository.getOrderedAttributeNamesByProgramId.mockResolvedValue(
        ['region', 'district'],
      );

      // Act
      const result = await service.getAccessGroupRegistrationAttributeNames({
        programId,
      });

      // Assert
      expect(result).toEqual(['region', 'district']);
    });

    it('should return an empty array when no access group levels are configured', async () => {
      // Arrange
      accessGroupLevelRepository.getOrderedAttributeNamesByProgramId.mockResolvedValue(
        [],
      );

      // Act
      const result = await service.getAccessGroupRegistrationAttributeNames({
        programId,
      });

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe('Validating access group registration attribute names', () => {
    it('should return an empty array when attributeNames is null', () => {
      // Act
      const result = service.validateAccessGroupRegistrationAttributeNames({
        programId,
        activeRegistrationAttributes: [],
        selectedAttributeNames: null,
      });

      // Assert
      expect(result).toEqual([]);
    });

    it('should return an empty array when attributeNames is an empty array', () => {
      // Act
      const result = service.validateAccessGroupRegistrationAttributeNames({
        programId,
        activeRegistrationAttributes: [],
        selectedAttributeNames: [],
      });

      // Assert
      expect(result).toEqual([]);
    });

    it('should return the attribute names when all are valid dropdown attributes', () => {
      // Arrange
      const programRegistrationAttributes = [
        createAttributeEntity({ name: 'region' }),
        createAttributeEntity({ name: 'district' }),
      ];

      // Act
      const result = service.validateAccessGroupRegistrationAttributeNames({
        programId,
        activeRegistrationAttributes: programRegistrationAttributes,
        selectedAttributeNames: ['region', 'district'],
      });

      // Assert
      expect(result).toEqual(['region', 'district']);
    });

    it('should throw when the same attribute name is provided more than once', async () => {
      // Arrange
      const programRegistrationAttributes = [
        createAttributeEntity({ name: 'region' }),
      ];

      // Act + Assert
      await expect(
        (async () =>
          service.validateAccessGroupRegistrationAttributeNames({
            programId,
            activeRegistrationAttributes: programRegistrationAttributes,
            selectedAttributeNames: ['region', 'region'],
          }))(),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should return the attribute names when exactly the maximum number of levels is provided', () => {
      // Arrange
      const attributeNames = createAttributeNames({
        count: MAX_ACCESS_GROUP_LEVELS,
      });
      const programRegistrationAttributes = attributeNames.map((name) =>
        createAttributeEntity({ name }),
      );

      // Act
      const result = service.validateAccessGroupRegistrationAttributeNames({
        programId,
        activeRegistrationAttributes: programRegistrationAttributes,
        selectedAttributeNames: attributeNames,
      });

      // Assert
      expect(result).toEqual(attributeNames);
    });

    it('should throw when more than the maximum number of levels is provided', async () => {
      // Arrange
      const attributeNames = createAttributeNames({
        count: MAX_ACCESS_GROUP_LEVELS + 1,
      });
      const programRegistrationAttributes = attributeNames.map((name) =>
        createAttributeEntity({ name }),
      );

      // Act + Assert
      await expect(
        (async () =>
          service.validateAccessGroupRegistrationAttributeNames({
            programId,
            activeRegistrationAttributes: programRegistrationAttributes,
            selectedAttributeNames: attributeNames,
          }))(),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should throw when an attribute does not exist on the program', async () => {
      // Act + Assert
      await expect(
        (async () =>
          service.validateAccessGroupRegistrationAttributeNames({
            programId,
            activeRegistrationAttributes: [],
            selectedAttributeNames: ['nonExistentAttribute'],
          }))(),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should throw when an attribute is not of type dropdown', async () => {
      // Arrange
      const programRegistrationAttributes = [
        createAttributeEntity({
          name: 'notes',
          type: RegistrationAttributeTypes.text,
        }),
      ];

      // Act + Assert
      await expect(
        (async () =>
          service.validateAccessGroupRegistrationAttributeNames({
            programId,
            activeRegistrationAttributes: programRegistrationAttributes,
            selectedAttributeNames: ['notes'],
          }))(),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });
  });

  describe('Validating whether an attribute delete is allowed', () => {
    it('should throw when deleting an attribute used for access group configuration', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'region' });

      // Act + Assert
      expect(() =>
        service.validateAttributeDeleteAllowed({
          accessGroupRegistrationAttributeNames: ['region'],
          existingAttribute: attribute,
        }),
      ).toThrow();
    });

    it('should not throw when deleting an attribute that is not used for access group configuration', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'notes' });

      // Act + Assert
      expect(() =>
        service.validateAttributeDeleteAllowed({
          accessGroupRegistrationAttributeNames: ['region'],
          existingAttribute: attribute,
        }),
      ).not.toThrow();
    });
  });

  describe('Checking whether an access group attribute type is violated', () => {
    it('should return true when the attribute is locked and its type changes', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'region' });

      // Act
      const result = service.isAccessGroupAttributeTypeViolated({
        accessGroupRegistrationAttributeNames: ['region'],
        existingAttribute: attribute,
        type: RegistrationAttributeTypes.text,
      });

      // Assert
      expect(result).toBe(true);
    });

    it('should return false when the attribute is locked and its type is unchanged', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'region' });

      // Act
      const result = service.isAccessGroupAttributeTypeViolated({
        accessGroupRegistrationAttributeNames: ['region'],
        existingAttribute: attribute,
        type: RegistrationAttributeTypes.dropdown,
      });

      // Assert
      expect(result).toBe(false);
    });

    it('should return false when the attribute is locked and no type is provided', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'region' });

      // Act
      const result = service.isAccessGroupAttributeTypeViolated({
        accessGroupRegistrationAttributeNames: ['region'],
        existingAttribute: attribute,
        type: undefined,
      });

      // Assert
      expect(result).toBe(false);
    });

    it('should return false when the attribute is not locked', () => {
      // Arrange
      const attribute = createAttributeEntity({ name: 'notes' });

      // Act
      const result = service.isAccessGroupAttributeTypeViolated({
        accessGroupRegistrationAttributeNames: ['region'],
        existingAttribute: attribute,
        type: RegistrationAttributeTypes.text,
      });

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('Validating whether an attribute update is allowed', () => {
    describe('Access group lock on type change', () => {
      it('allows clearing an override when the inferred type is dropdown', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          type: RegistrationAttributeTypes.dropdown,
          koboInferredType: RegistrationAttributeTypes.dropdown,
        });

        // Act & Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { type: null },
          }),
        ).resolves.not.toThrow();
      });

      it('rejects clearing an override when the inferred type is not dropdown', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          type: RegistrationAttributeTypes.dropdown,
          koboInferredType: RegistrationAttributeTypes.text,
        });

        // Act & Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { type: null },
          }),
        ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
      });

      it('should throw when changing the type of an attribute used for access group configuration', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          type: RegistrationAttributeTypes.dropdown,
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { type: RegistrationAttributeTypes.text },
          }),
        ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
      });

      it('should not throw when the type stays dropdown for an attribute used for access group configuration', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          type: RegistrationAttributeTypes.dropdown,
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { type: RegistrationAttributeTypes.dropdown },
          }),
        ).resolves.not.toThrow();
      });

      it('should not throw when changing the type of an attribute that is not used for access group configuration', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'notes',
          type: RegistrationAttributeTypes.dropdown,
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { type: RegistrationAttributeTypes.text },
          }),
        ).resolves.not.toThrow();
      });
    });

    describe('Access group lock on options change', () => {
      it('should throw when removing an option that is in use by a registration', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          id: 10,
          name: 'region',
          options: [
            { option: 'utrecht', label: { en: 'Utrecht' } },
            { option: 'zuidholland', label: { en: 'Zuid-Holland' } },
          ],
        });
        (
          registrationAttributeDataRepository.getValuesInUse as jest.Mock
        ).mockResolvedValue(new Set(['utrecht']));

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: {
              options: [{ option: 'zuidholland' }],
            },
          }),
        ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
      });

      it('should not throw when removing an option that is not in use by any registration or assignment', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          id: 10,
          name: 'region',
          options: [
            { option: 'utrecht', label: { en: 'Utrecht' } },
            { option: 'zuidholland', label: { en: 'Zuid-Holland' } },
          ],
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: {
              options: [{ option: 'zuidholland' }],
            },
          }),
        ).resolves.not.toThrow();
      });

      it('should not throw when an options update only relabels an existing option', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          options: [{ option: 'utrecht', label: { en: 'Utrecht' } }],
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: {
              options: [{ option: 'utrecht' }],
            },
          }),
        ).resolves.not.toThrow();
      });

      it('should not throw when an options update only adds a new option', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          options: [{ option: 'utrecht', label: { en: 'Utrecht' } }],
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: {
              options: [{ option: 'utrecht' }, { option: 'zuidholland' }],
            },
          }),
        ).resolves.not.toThrow();
      });

      it('should not throw when an options update happens on an attribute not used for access group configuration', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'notes',
          options: [{ option: 'a', label: { en: 'A' } }],
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,
            update: { options: [] },
          }),
        ).resolves.not.toThrow();
      });

      it('should not throw when options is null', async () => {
        // Arrange
        const attribute = createAttributeEntity({
          name: 'region',
          options: [{ option: 'utrecht', label: { en: 'Utrecht' } }],
        });

        // Act + Assert
        await expect(
          service.validateAttributeUpdateAllowed({
            accessGroupRegistrationAttributeNames: ['region'],
            existingAttribute: attribute,

            update: { options: null as any },
          }),
        ).resolves.not.toThrow();
      });
    });
  });
});
