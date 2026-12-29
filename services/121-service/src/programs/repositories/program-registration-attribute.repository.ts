import { InjectRepository } from '@nestjs/typeorm';
import { Equal, FindOptionsWhere, In, IsNull, Repository } from 'typeorm';

import { ProgramRegistrationAttributeEntity } from '@121-service/src/programs/entities/program-registration-attribute.entity';
import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';

export class ProgramRegistrationAttributeRepository extends Repository<ProgramRegistrationAttributeEntity> {
  constructor(
    @InjectRepository(ProgramRegistrationAttributeEntity)
    private readonly repository: Repository<ProgramRegistrationAttributeEntity>,
  ) {
    super(repository.target, repository.manager, repository.queryRunner);
  }

  public async getDropdownAttributes({
    programId,
    select,
  }: {
    programId: number;
    select?: string[];
  }) {
    const where: FindOptionsWhere<ProgramRegistrationAttributeEntity> = {
      program: { id: Equal(programId) },
    };
    if (select && select.length > 0) {
      where.name = In(select);
    }
    return await this.repository.find({
      where: [
        { ...where, type: Equal(RegistrationAttributeTypes.dropdown) },
        {
          ...where,
          type: IsNull(),
          koboInferredType: Equal(RegistrationAttributeTypes.dropdown),
        },
      ],
    });
  }

  public async getIdByNameAndProgramId({
    name,
    programId,
  }: {
    name: string;
    programId: number;
  }): Promise<number> {
    const result = await this.findOneOrFail({
      where: {
        programId: Equal(programId),
        name: Equal(name),
      },
      select: {
        id: true,
      },
    });

    return result.id;
  }

  public async getNamesByProgramId({
    programId,
  }: {
    programId: number;
  }): Promise<string[]> {
    const attributes = await this.repository.find({
      where: { programId: Equal(programId) },
      select: { name: true },
    });
    return attributes.map(({ name }) => name);
  }
}
