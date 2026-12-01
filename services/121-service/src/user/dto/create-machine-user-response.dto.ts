import { ApiProperty } from '@nestjs/swagger';

export class CreateMachineUserResponseDto {
  @ApiProperty({ example: 42 })
  public readonly id: number;

  @ApiProperty({ example: 'espo-connector' })
  public readonly username: string;

  @ApiProperty({
    example: 'Xk3v9Qm2...',
    description:
      'The API key. It is only shown once and cannot be retrieved later. If it is lost, delete the user to revoke its key and create a replacement machine user. If related activity prevents deletion, the key is still revoked, but the replacement must use a different username.',
  })
  public readonly apiKey: string;
}
