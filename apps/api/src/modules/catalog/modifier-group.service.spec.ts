import { Test } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { ModifierGroupService, normalizeSelectionRules } from "./modifier-group.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("normalizeSelectionRules", () => {
  const base = { selection_type: "multiple" as const, is_required: false, min_select: 0, max_select: 3 };

  it("pilih satu selalu maksimal 1", () => {
    expect(normalizeSelectionRules({ ...base, selection_type: "single", is_required: true })).toEqual(
      expect.objectContaining({ min_select: 1, max_select: 1 }),
    );
  });

  it("grup opsional tidak punya minimum, grup wajib minimal 1", () => {
    expect(normalizeSelectionRules({ ...base, min_select: 2 }).min_select).toBe(0);
    expect(normalizeSelectionRules({ ...base, is_required: true }).min_select).toBe(1);
  });

  it("menolak minimum melebihi maksimum", () => {
    expect(() => normalizeSelectionRules({ ...base, is_required: true, min_select: 4 })).toThrow(BadRequestException);
  });
});

describe("ModifierGroupService", () => {
  let service: ModifierGroupService;
  let prisma: {
    modifierGroup: { findMany: jest.Mock; findFirst: jest.Mock; create: jest.Mock; update: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  const actor = { userId: "user-1" };
  const row = { id: "grp-1", name: "Level Pedas", selection_type: "single", is_required: true, min_select: 1, max_select: 1 };

  beforeEach(async () => {
    prisma = {
      modifierGroup: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ModifierGroupService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ModifierGroupService);
  });

  it("create() menyisipkan business_id dari param dan mencatat audit", async () => {
    prisma.modifierGroup.create.mockResolvedValue(row);
    await service.create("biz-1", { name: "Level Pedas", is_required: true }, actor);

    expect(prisma.modifierGroup.create).toHaveBeenCalledWith({
      data: { business_id: "biz-1", name: "Level Pedas", selection_type: "single", is_required: true, min_select: 1, max_select: 1 },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "create_modifier_group", entity_id: "grp-1" }),
    });
  });

  it("update() menolak jika grup tidak ditemukan di business", async () => {
    prisma.modifierGroup.findFirst.mockResolvedValue(null);
    await expect(service.update("biz-1", "grp-x", { name: "Baru" }, actor)).rejects.toThrow(NotFoundException);
  });

  it("update() nama saja tidak mengubah aturan pilihan", async () => {
    prisma.modifierGroup.findFirst.mockResolvedValue(row);
    prisma.modifierGroup.update.mockResolvedValue(row);
    await service.update("biz-1", "grp-1", { name: "Pedas" }, actor);

    expect(prisma.modifierGroup.update).toHaveBeenCalledWith({ where: { id: "grp-1" }, data: { name: "Pedas" } });
  });

  it("softDelete() mengisi deleted_at", async () => {
    prisma.modifierGroup.findFirst.mockResolvedValue(row);
    prisma.modifierGroup.update.mockResolvedValue(row);

    await service.softDelete("biz-1", "grp-1", actor);

    expect(prisma.modifierGroup.update).toHaveBeenCalledWith({
      where: { id: "grp-1" },
      data: { deleted_at: expect.any(Date) },
    });
  });
});
