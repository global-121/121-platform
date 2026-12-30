import {
  Column,
  DataSource,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  ViewColumn,
  ViewEntity,
} from 'typeorm';

import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { TransactionEntity } from '@121-service/src/payments/transactions/entities/transaction.entity';
import { ProgramEntity } from '@121-service/src/programs/entities/program.entity';
import { RegistrationEntity } from '@121-service/src/registration/entities/registration.entity';
import { RegistrationAttributeDataEntity } from '@121-service/src/registration/entities/registration-attribute-data.entity';
import { DuplicateStatus } from '@121-service/src/registration/enum/duplicate-status.enum';
import { RegistrationStatusEnum } from '@121-service/src/registration/enum/registration-status.enum';
import { getDuplicateStatusSql } from '@121-service/src/registration/helpers/duplicate-status-sql.helper';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';
import { UILanguageTranslation } from '@121-service/src/shared/types/ui-language-translation.type';
import { nullableNumericColumnTransformer } from '@121-service/src/utils/nullable-numeric-column-transformer.const';

@ViewEntity({
  name: 'registration_view',
  expression: (dataSource: DataSource) =>
    dataSource
      .createQueryBuilder()
      .select('registration.id', 'id')
      .from(RegistrationEntity, 'registration')
      .addSelect(
        `CAST(CONCAT('PA #',registration."registrationProgramId") as VARCHAR)`,
        'personAffectedSequence',
      )
      .addSelect(
        `registration."registrationProgramId"`,
        'registrationProgramId',
      )
      .orderBy(`registration.registrationProgramId`, 'ASC')
      .addSelect('registration.created', 'created')
      .addSelect('registration.referenceId', 'referenceId')
      .addSelect('registration.registrationStatus', 'status')
      .addSelect('registration.programId', 'programId')
      .addSelect('registration.preferredLanguage', 'preferredLanguage')
      .addSelect('registration.inclusionScore', 'inclusionScore')
      .addSelect('fspconfig."name"', 'programFspConfigurationName')
      .addSelect('fspconfig."id"', 'programFspConfigurationId')
      .addSelect('fspconfig."fspName"', 'fspName')
      .addSelect('fspconfig.label', 'programFspConfigurationLabel')
      .addSelect('registration.paymentCount', 'paymentCount')
      .addSelect(
        'registration.maxPayments - registration.paymentCount',
        'paymentCountRemaining',
      )
      .addSelect(
        'registration.paymentAmountMultiplier',
        'paymentAmountMultiplier',
      )
      .addSelect(
        '"registration"."paymentAmountMultiplier"::text::numeric * "program"."fixedTransferValueNumeric"',
        'transferValue',
      )
      .addSelect('registration.maxPayments', 'maxPayments')
      .addSelect('registration.scope', 'scope')
      .leftJoin('registration.programFspConfiguration', 'fspconfig')
      .leftJoin('registration.program', 'program')
      .leftJoin('registration.latestMessage', 'latestMessage')
      .leftJoin('latestMessage.message', 'message')
      .addSelect(
        `COALESCE(message.type || ': ' || message.status,'no messages yet')`,
        'lastMessageStatus',
      )

      .addSelect(
        getDuplicateStatusSql({ registrationAlias: 'registration' }),
        'duplicateStatus',
      ),
})
export class RegistrationViewEntity {
  @ViewColumn()
  @PrimaryColumn()
  public id: number;

  @ViewColumn()
  public status: RegistrationStatusEnum;

  // eslint-disable-next-line custom-rules/typeorm-cascade-ondelete -- as cascade delete is not applicable for views
  @ManyToOne((_type) => ProgramEntity, (program) => program.registrations)
  @JoinColumn({ name: 'programId' })
  public program: ProgramEntity;
  @Column()
  public programId: number;

  @ViewColumn()
  public created: Date;

  @ViewColumn()
  public referenceId: string;

  @ViewColumn()
  public preferredLanguage: RegistrationPreferredLanguage;

  @ViewColumn()
  public inclusionScore: number;

  @ViewColumn()
  public paymentAmountMultiplier: number;

  @ViewColumn({ transformer: nullableNumericColumnTransformer })
  public transferValue: number | null;

  @ViewColumn()
  public fspName: Fsps;

  @ViewColumn()
  public programFspConfigurationId: number;

  @ViewColumn()
  public programFspConfigurationName: string;

  @ViewColumn()
  public programFspConfigurationLabel: UILanguageTranslation;

  /** This is an "auto" incrementing field with a registration ID per program. */
  @ViewColumn()
  public registrationProgramId: number;

  @ViewColumn()
  public personAffectedSequence: string;

  @ViewColumn()
  public maxPayments: number;

  @ViewColumn()
  public lastMessageStatus: string;

  @ViewColumn()
  public paymentCount: number;

  @ViewColumn()
  public paymentCountRemaining: number;

  @ViewColumn()
  public scope: string;

  @ViewColumn()
  public duplicateStatus: DuplicateStatus;

  @OneToMany(
    () => RegistrationAttributeDataEntity,
    (registrationData) => registrationData.registration,
  )
  public data: RegistrationAttributeDataEntity[];

  @OneToMany(
    () => RegistrationAttributeDataEntity,
    (registrationData) => registrationData.registration,
  )
  public dataSearchBy: RegistrationAttributeDataEntity[];

  @OneToMany(
    () => TransactionEntity,
    (transactions) => transactions.registration,
    {
      eager: true,
    },
  )
  public transactions: TransactionEntity[];
}
