import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import chunk from 'lodash/chunk';
import { Equal, Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { MessageContentType } from '@121-service/src/notifications/enum/message-type.enum';
import { MessageTemplateService } from '@121-service/src/notifications/message-template/message-template.service';
import { MessageSenderUserId } from '@121-service/src/notifications/types/message-sender-user-id.type';
import { ProgramFspConfigurationRepository } from '@121-service/src/program-fsp-configurations/program-fsp-configurations.repository';
import { ProgramEntity } from '@121-service/src/programs/entities/program.entity';
import { ProgramRegistrationAttributeEntity } from '@121-service/src/programs/entities/program-registration-attribute.entity';
import { getEffectiveRegistrationAttributeType } from '@121-service/src/programs/helpers/get-effective-registration-attribute-type.helper';
import { ProgramService } from '@121-service/src/programs/programs.service';
import { ImportResult } from '@121-service/src/registration/dto/bulk-import.dto';
import { RegistrationDataInfo } from '@121-service/src/registration/dto/registration-data-relation.model';
import { RegistrationEntity } from '@121-service/src/registration/entities/registration.entity';
import { RegistrationAttributeDataEntity } from '@121-service/src/registration/entities/registration-attribute-data.entity';
import {
  AttributeWithOptionalLabel,
  GenericRegistrationAttributes,
  RegistrationAttributeTypes,
} from '@121-service/src/registration/enum/registration-attribute.enum';
import { RegistrationStatusEnum } from '@121-service/src/registration/enum/registration-status.enum';
import { RegistrationValidationInputType } from '@121-service/src/registration/enum/registration-validation-input-type.enum';
import { ValidationRegistrationConfig } from '@121-service/src/registration/interfaces/validate-registration-config.interface';
import { ValidateRegistrationErrorObject } from '@121-service/src/registration/interfaces/validate-registration-error-object.interface';
import { ValidatedRegistrationInput } from '@121-service/src/registration/interfaces/validated-registration-input.interface';
import { RegistrationDataScopedRepository } from '@121-service/src/registration/modules/registration-data/repositories/registration-data.scoped.repository';
import { RegistrationScopedRepository } from '@121-service/src/registration/repositories/registration-scoped.repository';
import { InclusionScoreService } from '@121-service/src/registration/services/inclusion-score.service';
import { QueueRegistrationUpdateService } from '@121-service/src/registration/services/queue-registrations-update.service';
import { RegistrationsBulkService } from '@121-service/src/registration/services/registrations-bulk.service';
import { RegistrationsInputValidatorHelpers } from '@121-service/src/registration/validators/registrations-input.validator.helper';
import { RegistrationsInputValidator } from '@121-service/src/registration/validators/registrations-input-validator';
import { RegistrationsUpdateJobDto } from '@121-service/src/registrations-update-jobs/dto/registrations-update-job.dto';
import {
  MAX_REGISTRATION_BULK_PATCH_ROWS_PER_UPLOAD,
  MAX_REGISTRATION_IMPORT_ROWS_PER_UPLOAD,
} from '@121-service/src/shared/file-upload-row-limits';
import { FileImportService } from '@121-service/src/utils/file-import/file-import.service';

const BATCH_SIZE = 500;

@Injectable()
export class RegistrationsCreationService {
  @InjectRepository(ProgramRegistrationAttributeEntity)
  private readonly programRegistrationAttributeRepository: Repository<ProgramRegistrationAttributeEntity>;
  @InjectRepository(ProgramEntity)
  private readonly programRepository: Repository<ProgramEntity>;

  public constructor(
    private readonly inclusionScoreService: InclusionScoreService,
    private readonly programService: ProgramService,
    private readonly fileImportService: FileImportService,
    private readonly registrationDataScopedRepository: RegistrationDataScopedRepository,
    private readonly registrationScopedRepository: RegistrationScopedRepository,
    private readonly queueRegistrationUpdateService: QueueRegistrationUpdateService,
    private readonly registrationsInputValidator: RegistrationsInputValidator,
    private readonly programFspConfigurationRepository: ProgramFspConfigurationRepository,
    private readonly registrationBulkService: RegistrationsBulkService,
    private readonly messageTemplateService: MessageTemplateService,
  ) {}

  public async patchBulk(
    csvFile: Express.Multer.File,
    programId: number,
    userId: number,
    reason: string,
  ): Promise<void> {
    const bulkUpdateRecords = await this.fileImportService.validateCsv(
      csvFile,
      MAX_REGISTRATION_BULK_PATCH_ROWS_PER_UPLOAD,
    );

    // Do initial validation of the input without the checks that are slow
    // So the user gets some feedback immediately after upload
    // The rest of the checks will be done in the queue (the user will get no feedback of this)
    await this.validateBulkUpdateInput(bulkUpdateRecords, programId, userId);

    const REGISTRATIONS_PER_JOB = 100;
    const chunks = chunk(bulkUpdateRecords, REGISTRATIONS_PER_JOB);

    // Prepare the job array to push to the queue
    const updateJobs: Omit<RegistrationsUpdateJobDto, 'request'>[] = chunks.map(
      (recordsChunk) => {
        return {
          data: recordsChunk,
          programId,
          reason,
        };
      },
    );

    // Call to redis as concurrent operations in a batch
    for (let start = 0; start < updateJobs.length; start += BATCH_SIZE) {
      const end = Math.min(start + BATCH_SIZE, updateJobs.length);
      await Promise.allSettled(
        updateJobs
          .slice(start, end)
          .map((job) =>
            this.queueRegistrationUpdateService.addRegistrationsUpdateToQueue(
              job,
            ),
          ),
      );
    }
  }

  public async getImportRegistrationsTemplate(
    programId: number,
  ): Promise<string[]> {
    const genericAttributes: string[] = [
      GenericRegistrationAttributes.referenceId,
      GenericRegistrationAttributes.programFspConfigurationName,
      GenericRegistrationAttributes.preferredLanguage,
    ];
    const dynamicAttributes: string[] = (
      await this.getDynamicAttributes(programId)
    ).map((d) => d.name);

    const program = await this.programRepository.findOneByOrFail({
      id: programId,
    });
    // If paymentAmountMultiplier automatic, then drop from template
    if (!program.paymentAmountMultiplierFormula) {
      genericAttributes.push(
        String(GenericRegistrationAttributes.paymentAmountMultiplier),
      );
    }
    if (program.enableMaxPayments) {
      genericAttributes.push(String(GenericRegistrationAttributes.maxPayments));
    }
    if (program.enableScope) {
      genericAttributes.push(String(GenericRegistrationAttributes.scope));
    }

    const attributes = genericAttributes.concat(dynamicAttributes);
    return [...new Set(attributes)]; // Deduplicates attributes
  }

  public async importRegistrations({
    inputRegistrations,
    program,
    userId,
  }: {
    inputRegistrations: Record<string, string | boolean | number | undefined>[];
    program: ProgramEntity;
    userId: MessageSenderUserId;
  }): Promise<ImportResult> {
    const validatedImportRecords = await this.validateImportRegistrationsInput(
      inputRegistrations,
      program.id,
      userId,
    );
    return await this.importValidatedRegistrations({
      validatedImportRecords,
      program,
      userId,
    });
  }

  public async importRegistrationsFromCsv(
    csvFile: Express.Multer.File,
    program: ProgramEntity,
    userId: number,
  ): Promise<ImportResult> {
    const importRecords = await this.fileImportService.validateCsv(
      csvFile,
      MAX_REGISTRATION_IMPORT_ROWS_PER_UPLOAD,
    );
    // TODO: Improve the typing of what comes out validateCsv function to avoid this cast
    return this.importRegistrations({
      inputRegistrations: importRecords as Record<
        string,
        string | boolean | number | undefined
      >[],
      program,
      userId,
    });
  }

  public async importValidatedRegistrations({
    validatedImportRecords,
    program,
    userId,
  }: {
    validatedImportRecords: ValidatedRegistrationInput[];
    program: ProgramEntity;
    userId: MessageSenderUserId;
  }): Promise<ImportResult> {
    let countImported = 0;
    const dynamicAttributes = await this.getDynamicAttributes(program.id);
    const registrations: RegistrationEntity[] = [];
    const customDataList: Record<string, unknown>[] = [];

    const programFspConfigurations = await this.getProgramFspConfigurations(
      validatedImportRecords,
      program,
    );

    for await (const record of validatedImportRecords) {
      const registration = new RegistrationEntity();
      registration.referenceId = record.referenceId || uuid();
      registration.preferredLanguage = record.preferredLanguage ?? null;
      registration.program = program;
      registration.inclusionScore = 0;
      registration.registrationStatus = null;
      const customData = {};
      if (!program.paymentAmountMultiplierFormula) {
        registration.paymentAmountMultiplier =
          record.paymentAmountMultiplier || 1;
      }
      if (program.enableMaxPayments) {
        registration.maxPayments = record.maxPayments;
      }
      if (program.enableScope) {
        registration.scope = record.scope || '';
      }
      for await (const att of dynamicAttributes) {
        if (att.type === RegistrationAttributeTypes.boolean) {
          customData[att.name] =
            RegistrationsInputValidatorHelpers.inputToBoolean(
              record.data[att.name],
            );
        } else {
          customData[att.name] = record.data[att.name];
        }
      }

      registration.programFspConfiguration =
        programFspConfigurations[record.programFspConfigurationName!];

      registrations.push(registration);
      customDataList.push(customData);
    }

    // Save registrations using .save to properly set registrationProgramId
    const savedRegistrations: RegistrationEntity[] = [];
    for await (const registration of registrations) {
      const savedRegistration =
        await this.registrationScopedRepository.save(registration);
      savedRegistrations.push(savedRegistration);
    }

    // Save registration data in bulk for performance
    const dynamicAttributeRelations =
      await this.programService.getAllRelationProgram(program.id);
    let registrationDataArrayAllPa: RegistrationAttributeDataEntity[] = [];
    for (const [i, registration] of savedRegistrations.entries()) {
      const registrationDataArray = this.prepareRegistrationData(
        registration,
        customDataList[i],
        dynamicAttributeRelations,
      );
      registrationDataArrayAllPa = registrationDataArrayAllPa.concat(
        registrationDataArray,
      );
      countImported += 1;
    }
    await this.registrationDataScopedRepository.save(
      registrationDataArrayAllPa,
      {
        chunk: 5000,
      },
    );

    const isTemplateAvailable =
      await this.messageTemplateService.isTemplateAvailable(
        program.id,
        RegistrationStatusEnum.new,
      );

    const referenceIds = savedRegistrations.map(
      (registration) => registration.referenceId,
    );
    const messageContentDetails = isTemplateAvailable
      ? {
          messageTemplateKey: RegistrationStatusEnum.new,
          messageContentType: MessageContentType.new,
          message: '',
        }
      : {};
    await this.registrationBulkService.applyRegistrationStatusChangeAndSendMessageByReferenceIds(
      {
        referenceIds,
        programId: program.id,
        registrationStatus: RegistrationStatusEnum.new,
        userId,
        messageContentDetails,
      },
    );

    // Store inclusion score and paymentAmountMultiplierFormula if it's relevant
    const programHasScore = await this.programHasInclusionScore(program.id);
    for await (const registration of savedRegistrations) {
      if (programHasScore) {
        await this.inclusionScoreService.calculateInclusionScore(
          registration.referenceId,
        );
      }
      if (program.paymentAmountMultiplierFormula) {
        await this.inclusionScoreService.calculatePaymentAmountMultiplier(
          program,
          registration.referenceId,
        );
      }
    }

    return { aggregateImportResult: { countImported } };
  }

  private async getProgramFspConfigurations(
    validatedImportRecords: ValidatedRegistrationInput[],
    program: ProgramEntity,
  ) {
    const programFspConfigurations = {};
    const uniqueConfigNames = Array.from(
      new Set(
        validatedImportRecords
          .filter((record) => record.programFspConfigurationName !== undefined)
          .map((record) => record.programFspConfigurationName),
      ),
    );
    for (const programFspConfigurationName of uniqueConfigNames) {
      programFspConfigurations[programFspConfigurationName!] =
        await this.programFspConfigurationRepository.findOneOrFail({
          where: {
            name: Equal(programFspConfigurationName ?? ''),
            programId: Equal(program.id),
          },
        });
    }
    return programFspConfigurations;
  }

  private async programHasInclusionScore(programId: number): Promise<boolean> {
    const programRegistrationAttributes =
      await this.programRegistrationAttributeRepository.find({
        where: {
          programId: Equal(programId),
        },
      });
    for (const attribute of programRegistrationAttributes) {
      if (
        attribute.scoring != null &&
        JSON.stringify(attribute.scoring) !== '{}'
      ) {
        return true;
      }
    }
    return false;
  }

  private prepareRegistrationData(
    registration: RegistrationEntity,
    customData: object,
    dynamicAttributeRelations: RegistrationDataInfo[],
  ): RegistrationAttributeDataEntity[] {
    const registrationDataArray: RegistrationAttributeDataEntity[] = [];
    for (const att of dynamicAttributeRelations) {
      let values: unknown[] = [];
      if (att.type === RegistrationAttributeTypes.boolean) {
        values.push(
          RegistrationsInputValidatorHelpers.inputToBoolean(
            customData[att.name],
          ),
        );
      } else if (att.type === RegistrationAttributeTypes.text) {
        values.push(customData[att.name] ? customData[att.name] : '');
      } else if (att.type === RegistrationAttributeTypes.multiSelect) {
        values = customData[att.name].split('|');
      } else {
        values.push(customData[att.name]);
      }
      for (const value of values) {
        if (value != null) {
          const registrationData = new RegistrationAttributeDataEntity();
          registrationData.registration = registration;
          registrationData.value = value as string;
          registrationData.programRegistrationAttributeId =
            att.relation.programRegistrationAttributeId;
          registrationDataArray.push(registrationData);
        }
      }
    }
    return registrationDataArray;
  }

  private async getDynamicAttributes(
    programId: number,
  ): Promise<AttributeWithOptionalLabel[]> {
    const programRegistrationAttributes = (
      await this.programRegistrationAttributeRepository.find({
        where: { program: { id: Equal(programId) } },
        order: { name: 'ASC' },
      })
    ).map((attribute) => {
      return {
        id: attribute.id,
        name: attribute.name,
        type: getEffectiveRegistrationAttributeType({
          type: attribute.type,
          koboInferredType: attribute.koboInferredType,
        }),
        options: attribute.options,
        isRequired: attribute.isRequired,
      } as AttributeWithOptionalLabel;
    });
    return programRegistrationAttributes;
  }

  public async validateImportRegistrationsInput(
    registrationInputToValidate: Record<
      string,
      string | boolean | number | undefined
    >[],
    programId: number,
    userId: MessageSenderUserId,
  ): Promise<ValidatedRegistrationInput[]> {
    const validationConfig: ValidationRegistrationConfig = {
      validateExistingReferenceId: true,
    };
    this.registrationsInputValidator.validateUniqueReferenceIds(
      registrationInputToValidate,
    );
    const { validRegistrations, errors } =
      await this.registrationsInputValidator.validateAndCleanInput({
        registrationInputArray: registrationInputToValidate,
        programId,
        userId,
        typeOfInput: RegistrationValidationInputType.create,
        validationConfig,
      });
    this.throwIfValidationErrors(errors);
    return validRegistrations;
  }

  private async validateBulkUpdateInput(
    csvArray: any[],
    programId: number,
    userId: number,
  ): Promise<void> {
    const validationConfig: ValidationRegistrationConfig = {
      validateExistingReferenceId: false,
    };
    const { errors } =
      await this.registrationsInputValidator.validateAndCleanInput({
        registrationInputArray: csvArray,
        programId,
        userId,
        typeOfInput: RegistrationValidationInputType.bulkUpdate,
        validationConfig,
      });
    this.throwIfValidationErrors(errors);
  }

  private throwIfValidationErrors(
    errors: ValidateRegistrationErrorObject[],
  ): void {
    if (errors.length > 0) {
      throw new HttpException(
        errors.map(({ index, ...rest }) => ({
          ...rest,
          lineNumber: index + 1,
        })),
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
