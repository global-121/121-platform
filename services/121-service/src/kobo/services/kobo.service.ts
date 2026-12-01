import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Equal, Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { FSP_QUESTION_NAME } from '@121-service/src/kobo/consts/fsp-question-name.const';
import { KOBO_ALLOWED_REGISTRATION_VIEW_ATTRIBUTES } from '@121-service/src/kobo/consts/kobo-allowed-registration-view-attributes.const';
import { KoboResponseDto } from '@121-service/src/kobo/dtos/kobo-response.dto';
import { KoboEntity } from '@121-service/src/kobo/entities/kobo.entity';
import { KoboFormDefinition } from '@121-service/src/kobo/interfaces/kobo-form-definition.interface';
import { KoboSurveyItemCleaned } from '@121-service/src/kobo/interfaces/kobo-survey-item-cleaned.interface';
import { KoboEntityMapper } from '@121-service/src/kobo/mappers/kobo-entity.mapper';
import { KoboFormDefinitionMapper } from '@121-service/src/kobo/mappers/kobo-form-definition.mapper';
import { KoboLanguageMapper } from '@121-service/src/kobo/mappers/kobo-language.mapper';
import { KoboValidationService } from '@121-service/src/kobo/services/kobo.validation.service';
import { KoboApiService } from '@121-service/src/kobo/services/kobo-api.service';
import { KoboSurveyProcessorService } from '@121-service/src/kobo/services/kobo-survey-processor.service';
import { ProgramFspConfigurationRepository } from '@121-service/src/program-fsp-configurations/program-fsp-configurations.repository';
import { ProgramRegistrationAttributesService } from '@121-service/src/program-registration-attributes/program-registration-attributes.service';
import { ProgramService } from '@121-service/src/programs/programs.service';
import { ProgramRepository } from '@121-service/src/programs/repositories/program.repository';
import { GenericRegistrationAttributes } from '@121-service/src/registration/enum/registration-attribute.enum';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';

@Injectable()
export class KoboService {
  @InjectRepository(KoboEntity)
  private readonly koboRepository: Repository<KoboEntity>;

  constructor(
    private readonly koboApiService: KoboApiService,
    private readonly koboValidationService: KoboValidationService,
    private readonly programFspConfigurationRepository: ProgramFspConfigurationRepository,
    private readonly koboSurveyProcessorService: KoboSurveyProcessorService,
    private readonly programService: ProgramService,
    private readonly programRepository: ProgramRepository,
    private readonly programRegistrationAttributesService: ProgramRegistrationAttributesService,
  ) {}

  public async getKoboData({
    programId,
  }: {
    programId: number;
  }): Promise<KoboResponseDto> {
    const koboEntity = await this.koboRepository.findOne({
      where: { programId: Equal(programId) },
    });
    if (!koboEntity) {
      throw new HttpException('Kobo data not found', HttpStatus.NOT_FOUND);
    }

    return KoboEntityMapper.mapEntityToDto(koboEntity);
  }

  public async integrateKobo({
    programId,
    assetUid,
    token,
    url,
    dryRun,
  }: {
    programId: number;
    assetUid: string;
    token: string;
    url: string;
    dryRun: boolean;
  }): Promise<{
    message: string;
    dryRun: boolean;
    name: string | null;
  }> {
    await this.programService.findProgramOrThrow(programId);
    const fspConfigs = await this.programFspConfigurationRepository.count({
      where: { programId: Equal(programId) },
    });
    if (fspConfigs < 1) {
      throw new HttpException(
        'Program needs to have at least one FSP configured',
        HttpStatus.BAD_REQUEST,
      );
    }

    const formDefinition = await this.getFormDefinitionOrThrow({
      assetUid,
      token,
      url,
    });

    const existingWebhookEndpoints =
      await this.koboApiService.getExistingKoboWebhooks({
        assetUid,
        token,
        baseUrl: url,
      });

    if (existingWebhookEndpoints.length > 0) {
      throw new HttpException(
        this.buildWebhookErrorMessage(existingWebhookEndpoints),
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.koboValidationService.validateKoboFormDefinition({
      formDefinition,
      programId,
    });

    if (dryRun) {
      return {
        message: 'Dry run successful - validation passed',
        name: formDefinition.name,
        dryRun: true,
      };
    }

    const webhookAuthUsername = uuid();
    const webhookAuthPassword = uuid();

    await this.koboApiService.createKoboWebhook({
      assetUid,
      token,
      baseUrl: url,
      webhookAuthUsername,
      webhookAuthPassword,
    });

    await this.upsertKoboEntity({
      formDefinition,
      programId,
      assetUid,
      token,
      url,
      name: formDefinition.name,
      webhookAuthUsername,
      webhookAuthPassword,
    });

    await this.updateProgramWithKoboForm({
      formDefinition,
      programId,
    });

    return {
      message: 'Kobo form integrated successfully',
      name: formDefinition.name,
      dryRun: false,
    };
  }

  public async refreshKoboForm({
    programId,
  }: {
    programId: number;
  }): Promise<{ name: string | null; updated: boolean }> {
    const koboIntegration = await this.koboRepository.findOne({
      where: { programId: Equal(programId) },
    });
    if (!koboIntegration) {
      throw new HttpException(
        'No Kobo integration found for this program',
        HttpStatus.NOT_FOUND,
      );
    }

    const formDefinition = await this.getFormDefinitionOrThrow({
      assetUid: koboIntegration.assetUid,
      token: koboIntegration.token,
      url: koboIntegration.url,
    });

    if (formDefinition.versionId === koboIntegration.versionId) {
      return { name: formDefinition.name, updated: false };
    }

    await this.applyFormDefinitionToProgram({
      formDefinition,
      programId,
      currentVersionId: koboIntegration.versionId,
    });

    return { name: formDefinition.name, updated: true };
  }

  public async applyFormDefinitionToProgram({
    formDefinition,
    programId,
    currentVersionId,
  }: {
    formDefinition: KoboFormDefinition;
    programId: number;
    currentVersionId: string;
  }): Promise<void> {
    await this.koboValidationService.validateKoboFormDefinition({
      formDefinition,
      programId,
    });
    await this.updateProgramWithKoboForm({
      formDefinition,
      programId,
    });

    await this.koboRepository.update(
      { programId, versionId: currentVersionId },
      {
        versionId: formDefinition.versionId,
        dateDeployed: formDefinition.dateDeployed,
        name: formDefinition.name,
      },
    );
  }

  public async getFormDefinitionOrThrow({
    assetUid,
    token,
    url,
  }: {
    assetUid: string;
    token: string;
    url: string;
  }): Promise<KoboFormDefinition> {
    const asset = await this.koboApiService.getDeployedAssetOrThrow({
      assetUid,
      token,
      baseUrl: url,
    });

    return KoboFormDefinitionMapper.koboAssetDtoToKoboFormDefinition({
      asset,
    });
  }

  private async upsertKoboEntity({
    formDefinition,
    programId,
    assetUid,
    token,
    url,
    name,
    webhookAuthUsername,
    webhookAuthPassword,
  }: {
    formDefinition: KoboFormDefinition;
    programId: number;
    assetUid: string;
    token: string;
    url: string;
    name: string | null;
    webhookAuthUsername: string;
    webhookAuthPassword: string;
  }): Promise<void> {
    const existingKoboEntity = await this.koboRepository.findOne({
      where: { programId: Equal(programId) },
    });

    const entityData = KoboEntityMapper.formDefinitionToEntity({
      formDefinition,
      programId,
      assetUid,
      token,
      url,
      name,
      webhookAuthUsername,
      webhookAuthPassword,
    });

    if (existingKoboEntity) {
      Object.assign(existingKoboEntity, entityData);
      await this.koboRepository.save(existingKoboEntity);
    } else {
      const koboEntity = this.koboRepository.create(entityData);
      await this.koboRepository.save(koboEntity);
    }
  }

  public async updateProgramWithKoboForm({
    formDefinition,
    programId,
  }: {
    formDefinition: KoboFormDefinition;
    programId: number;
  }): Promise<void> {
    const languageIsoCodes = KoboLanguageMapper.getLanguageIsoCodes({
      koboLanguages: formDefinition.languages,
    });

    await this.upsertProgramAttributesFromKoboFormDefinition({
      koboSurveyItems: formDefinition.survey,
      programId,
      languageIsoCodes,
    });

    await this.addLanguagesToProgram({
      languageIsoCodes,
      programId,
    });
  }

  private async upsertProgramAttributesFromKoboFormDefinition({
    koboSurveyItems,
    programId,
    languageIsoCodes,
  }: {
    koboSurveyItems: KoboSurveyItemCleaned[];
    programId: number;
    languageIsoCodes: RegistrationPreferredLanguage[];
  }): Promise<void> {
    const programRegistrationAttributes =
      this.koboSurveyProcessorService.surveyToProgramRegistrationAttributes({
        surveyItems: koboSurveyItems,
        languageIsoCodes,
      });

    // Filter out registration view attributes as they're already part of RegistrationViewEntity
    const isNotRegistrationViewAttribute = (attr: { name: string }) => {
      return !KOBO_ALLOWED_REGISTRATION_VIEW_ATTRIBUTES[attr.name];
    };

    // Filter out "fsp" as it's a special field which we later use to determine the programFspConfigurationName of incoming Kobo submission
    // The reason we map this is because "fsp" is less confusing to non-technical users than programFspConfigurationName
    const isNotFsp = (attr: { name: string }) => {
      return attr.name !== FSP_QUESTION_NAME;
    };

    const genericRegistrationAttributeNames = new Set(
      Object.values(GenericRegistrationAttributes).map((name) =>
        name.toLowerCase(),
      ),
    );

    const isCustomRegistrationAttribute = ({ name }: { name: string }) => {
      return !genericRegistrationAttributeNames.has(name.toLowerCase());
    };

    const attributesToUpsert = programRegistrationAttributes
      .filter(isNotRegistrationViewAttribute)
      .filter(isNotFsp)
      .filter(isCustomRegistrationAttribute);

    await this.programRegistrationAttributesService.upsertProgramRegistrationAttributes(
      {
        programId,
        programRegistrationAttributes: attributesToUpsert,
      },
    );
  }

  private async addLanguagesToProgram({
    languageIsoCodes,
    programId,
  }: {
    languageIsoCodes: RegistrationPreferredLanguage[];
    programId: number;
  }): Promise<void> {
    const program = await this.programRepository.findByIdOrFail(programId);

    const combinedLanguages = [
      ...new Set([...program.languages, ...languageIsoCodes]),
    ];
    await this.programService.updateProgram(programId, {
      languages: combinedLanguages,
    });
  }

  private buildWebhookErrorMessage(webhookEndpoints: string[]): string {
    if (webhookEndpoints.length === 1) {
      return `This Kobo form already has a webhook configured: ${webhookEndpoints[0]}. Please remove it before integrating with 121 Platform.`;
    }

    const webhooksList = webhookEndpoints.join(', ');

    return `This Kobo form already has ${webhookEndpoints.length} webhooks configured: ${webhooksList}. Please remove them before integrating with 121 Platform.`;
  }
}
