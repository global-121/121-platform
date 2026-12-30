import { RegistrationStatusEnum } from '@121-service/src/registration/enum/registration-status.enum';

// Correlated per registration, so only the registrations that are actually queried get checked
export const getDuplicateStatusSql = ({
  registrationAlias,
}: {
  registrationAlias: string;
}): string => `
        (CASE
            WHEN ${registrationAlias}."registrationStatus" != '${RegistrationStatusEnum.declined}' AND EXISTS (
              SELECT 1
              FROM "121-service".registration_attribute_data d1
              INNER JOIN "121-service".program_registration_attribute pra
                ON pra.id = d1."programRegistrationAttributeId" AND pra."duplicateCheck" = true
              INNER JOIN "121-service".registration_attribute_data d2
                ON d2."programRegistrationAttributeId" = d1."programRegistrationAttributeId"
                AND d2.value = d1.value
                AND d2."registrationId" != d1."registrationId"
              INNER JOIN "121-service".registration registration2
                ON registration2.id = d2."registrationId"
                AND registration2."registrationStatus" != '${RegistrationStatusEnum.declined}'
              WHERE d1."registrationId" = ${registrationAlias}.id
                AND d1.value != ''
                AND NOT EXISTS (
                  SELECT 1
                  FROM "121-service".unique_registration_pair rup
                  WHERE rup."smallerRegistrationId" = LEAST(d1."registrationId", d2."registrationId")
                    AND rup."largerRegistrationId" = GREATEST(d1."registrationId", d2."registrationId")
                )
            ) THEN 'duplicate'
        ELSE 'unique'
        END)
        `;
