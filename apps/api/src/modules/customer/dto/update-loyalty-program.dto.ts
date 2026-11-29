import { IsInt, IsNumber, IsPositive, Min } from "class-validator";

export class UpdateLoyaltyProgramDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  points_per_amount!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  point_value!: number;

  @IsInt()
  @Min(1)
  min_redeem_points!: number;
}
