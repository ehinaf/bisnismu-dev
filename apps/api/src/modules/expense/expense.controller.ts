import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { UploadedImage } from "../../common/utils/uploads";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { ExpenseCategoryService } from "./expense-category.service";
import { ExpenseService } from "./expense.service";
import { ExpenseReceiptService, MAX_RECEIPT_BYTES } from "./expense-receipt.service";
import { CreateExpenseCategoryDto } from "./dto/create-expense-category.dto";
import { UpdateExpenseCategoryDto } from "./dto/update-expense-category.dto";
import { CreateExpenseDto } from "./dto/create-expense.dto";
import { UpdateExpenseDto } from "./dto/update-expense.dto";
import { ExpenseQueryDto } from "./dto/expense-query.dto";

// PENTING: rute statis "/expenses/categories" WAJIB dideklarasikan sebelum
// rute dinamis "/expenses/:id" di controller yang sama, kalau tidak
// "categories" akan tertangkap sebagai nilai :id (NestJS mencocokkan rute
// berdasar urutan deklarasi, bukan spesifisitas).
@UseGuards(JwtAuthGuard)
@Controller("expenses")
export class ExpenseController {
  constructor(
    private readonly categoryService: ExpenseCategoryService,
    private readonly expenseService: ExpenseService,
    private readonly receiptService: ExpenseReceiptService,
  ) {}

  @Get("categories")
  listCategories(@CurrentUser() user: JwtPayload) {
    return this.categoryService.list(user.business_id);
  }

  @Get("categories/:id")
  getCategory(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.categoryService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("categories")
  createCategory(@CurrentUser() user: JwtPayload, @Body() dto: CreateExpenseCategoryDto) {
    return this.categoryService.create(user.business_id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch("categories/:id")
  updateCategory(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateExpenseCategoryDto) {
    return this.categoryService.update(user.business_id, id, dto);
  }

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: ExpenseQueryDto) {
    return this.expenseService.list(user.business_id, query);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.expenseService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateExpenseDto) {
    return this.expenseService.create(user.business_id, user.sub, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id")
  update(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: UpdateExpenseDto,
    @Ip() ip: string,
  ) {
    return this.expenseService.update(user.business_id, id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id")
  remove(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.expenseService.softDelete(user.business_id, id, { userId: user.sub, ip });
  }

  // Foto nota berisi data keuangan: hanya manajemen, dan tidak disajikan statis.
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Get(":id/receipt")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async getReceipt(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    const { buffer, contentType } = await this.receiptService.read(user.business_id, id);
    return new StreamableFile(buffer, { type: contentType });
  }

  // Multipart field "file"; batas ukuran juga dipasang di multer.
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/receipt")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_RECEIPT_BYTES, files: 1 } }))
  uploadReceipt(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Ip() ip: string,
  ) {
    return this.receiptService.attach(user.business_id, id, file, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id/receipt")
  removeReceipt(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.receiptService.remove(user.business_id, id, { userId: user.sub, ip });
  }
}
