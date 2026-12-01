import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Ip, Param, Patch, Post, Put, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { ItemService } from "./item.service";
import { ItemImageService, MAX_ITEM_IMAGE_BYTES, type UploadedImage } from "./item-image.service";
import { VariantService } from "./variant.service";
import { PriceTierService } from "./price-tier.service";
import { ItemModifierGroupService } from "./item-modifier-group.service";
import { CreateItemDto } from "./dto/create-item.dto";
import { UpdateItemDto } from "./dto/update-item.dto";
import { CreateVariantDto } from "./dto/create-variant.dto";
import { UpdateVariantDto } from "./dto/update-variant.dto";
import { CreatePriceTierDto } from "./dto/create-price-tier.dto";
import { UpdatePriceTierDto } from "./dto/update-price-tier.dto";
import { RecipeService } from "./recipe.service";
import { SetRecipeDto } from "./dto/set-recipe.dto";
import { SetBundleComponentsDto } from "./dto/set-bundle-components.dto";
import { ItemImportService } from "./item-import.service";
import { ImportItemsDto } from "./dto/import-items.dto";

@UseGuards(JwtAuthGuard)
@Controller("catalog/items")
export class ItemController {
  constructor(
    private readonly itemService: ItemService,
    private readonly variantService: VariantService,
    private readonly priceTierService: PriceTierService,
    private readonly itemModifierGroupService: ItemModifierGroupService,
    private readonly recipeService: RecipeService,
    private readonly itemImageService: ItemImageService,
    private readonly itemImportService: ItemImportService,
  ) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.itemService.list(user.business_id);
  }

  @Get(":id/pos-options")
  posOptions(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.itemService.posOptions(user.business_id, id);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.itemService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateItemDto) {
    return this.itemService.create(user.business_id, dto);
  }

  /** Impor banyak produk dari spreadsheet; `dry_run` = pratinjau saja. */
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("import")
  @HttpCode(HttpStatus.OK)
  importItems(@CurrentUser() user: JwtPayload, @Body() dto: ImportItemsDto, @Ip() ip: string) {
    return this.itemImportService.import(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateItemDto, @Ip() ip: string) {
    return this.itemService.update(user.business_id, id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id")
  remove(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.itemService.softDelete(user.business_id, id);
  }

  // Foto produk: multipart field "file". Batas ukuran juga dipasang di multer
  // supaya berkas raksasa ditolak sebelum seluruhnya masuk memori.
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/image")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_ITEM_IMAGE_BYTES, files: 1 } }))
  uploadImage(@CurrentUser() user: JwtPayload, @Param("id") id: string, @UploadedFile() file: UploadedImage | undefined) {
    return this.itemImageService.upload(user.business_id, id, file);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id/image")
  removeImage(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.itemImageService.remove(user.business_id, id);
  }

  @Get(":id/variants")
  listVariants(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.variantService.list(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/variants")
  createVariant(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: CreateVariantDto) {
    return this.variantService.create(user.business_id, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id/variants/:variantId")
  updateVariant(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body() dto: UpdateVariantDto,
    @Ip() ip: string,
  ) {
    return this.variantService.update(user.business_id, id, variantId, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id/variants/:variantId")
  removeVariant(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Param("variantId") variantId: string) {
    return this.variantService.softDelete(user.business_id, id, variantId);
  }

  @Get(":id/price-tiers")
  listPriceTiers(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.priceTierService.list(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/price-tiers")
  createPriceTier(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: CreatePriceTierDto,
    @Ip() ip: string,
  ) {
    return this.priceTierService.create(user.business_id, id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id/price-tiers/:tierId")
  updatePriceTier(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("tierId") tierId: string,
    @Body() dto: UpdatePriceTierDto,
    @Ip() ip: string,
  ) {
    return this.priceTierService.update(user.business_id, id, tierId, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id/price-tiers/:tierId")
  removePriceTier(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("tierId") tierId: string,
    @Ip() ip: string,
  ) {
    return this.priceTierService.softDelete(user.business_id, id, tierId, { userId: user.sub, ip });
  }

  @Get(":id/recipe")
  listRecipe(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.recipeService.listRecipe(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Put(":id/recipe")
  setRecipe(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: SetRecipeDto) {
    return this.recipeService.setRecipe(user.business_id, id, dto, user.sub);
  }

  @Get(":id/bundle-components")
  listBundleComponents(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.recipeService.listBundleComponents(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Put(":id/bundle-components")
  setBundleComponents(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: SetBundleComponentsDto) {
    return this.recipeService.setBundleComponents(user.business_id, id, dto, user.sub);
  }

  @Get(":id/modifier-groups")
  listModifierGroups(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.itemModifierGroupService.list(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/modifier-groups/:groupId")
  attachModifierGroup(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Param("groupId") groupId: string) {
    return this.itemModifierGroupService.attach(user.business_id, id, groupId);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id/modifier-groups/:groupId")
  detachModifierGroup(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Param("groupId") groupId: string) {
    return this.itemModifierGroupService.detach(user.business_id, id, groupId);
  }
}
