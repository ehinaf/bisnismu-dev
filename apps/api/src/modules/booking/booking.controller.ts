import { Body, Controller, Get, Ip, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { BookingQueryDto } from "./dto/booking-query.dto";
import { BookingSummaryQueryDto } from "./dto/booking-summary-query.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";
import { UpdateBookingDto } from "./dto/update-booking.dto";
import { BookingService } from "./booking.service";

@UseGuards(JwtAuthGuard)
@Controller("bookings")
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: BookingQueryDto) {
    return this.bookingService.list(user.business_id, query.outlet_id, query.from, query.to);
  }

  // Rute statis harus dideklarasikan sebelum ":id".
  @Get("summary")
  summary(@CurrentUser() user: JwtPayload, @Query() query: BookingSummaryQueryDto) {
    return this.bookingService.summary(user.business_id, query.outlet_id, query.day_start, query.day_end);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.bookingService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager", "cashier")
  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateBookingDto, @Ip() ip: string) {
    return this.bookingService.create(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateBookingDto, @Ip() ip: string) {
    return this.bookingService.update(user.business_id, { userId: user.sub, ip }, id, dto);
  }
}
