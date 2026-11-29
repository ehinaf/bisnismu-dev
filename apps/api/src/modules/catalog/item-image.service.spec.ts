import { BadRequestException, NotFoundException } from "@nestjs/common";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectImageExtension, ItemImageService, MAX_ITEM_IMAGE_BYTES } from "./item-image.service";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);

describe("detectImageExtension", () => {
  it("mengenali JPG, PNG, dan WebP dari isi berkas", () => {
    expect(detectImageExtension(JPG)).toBe("jpg");
    expect(detectImageExtension(PNG)).toBe("png");
    expect(detectImageExtension(WEBP)).toBe("webp");
  });

  it("menolak berkas lain walau namanya .png", () => {
    expect(detectImageExtension(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(detectImageExtension(Buffer.from("GIF89a"))).toBeNull();
  });
});

describe("ItemImageService", () => {
  let dir: string;
  let prisma: { item: { update: jest.Mock } };
  let items: { getOne: jest.Mock };
  let service: ItemImageService;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "bisnismu-uploads-"));
    process.env.UPLOAD_DIR = dir;
    prisma = { item: { update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: "item-1", ...data })) } };
    items = { getOne: jest.fn().mockResolvedValue({ id: "item-1", image_url: null }) };
    service = new ItemImageService(prisma as never, items as never);
  });

  afterEach(() => {
    delete process.env.UPLOAD_DIR;
    rmSync(dir, { recursive: true, force: true });
  });

  it("menyimpan foto di folder bisnis & mengisi image_url", async () => {
    const item = await service.upload("biz-1", "item-1", { buffer: PNG, size: PNG.length });

    expect(items.getOne).toHaveBeenCalledWith("biz-1", "item-1");
    expect(item.image_url).toMatch(/^\/uploads\/items\/biz-1\/[0-9a-f-]{36}\.png$/);
    expect(readdirSync(join(dir, "items", "biz-1"))).toHaveLength(1);
  });

  it("menghapus berkas foto lama milik bisnis yang sama saat diganti", async () => {
    mkdirSync(join(dir, "items", "biz-1"), { recursive: true });
    writeFileSync(join(dir, "items", "biz-1", "lama.png"), PNG);
    items.getOne.mockResolvedValue({ id: "item-1", image_url: "/uploads/items/biz-1/lama.png" });

    await service.upload("biz-1", "item-1", { buffer: JPG, size: JPG.length });

    expect(existsSync(join(dir, "items", "biz-1", "lama.png"))).toBe(false);
  });

  it("tidak menyentuh berkas di luar folder bisnisnya (path traversal)", async () => {
    mkdirSync(join(dir, "items", "biz-2"), { recursive: true });
    writeFileSync(join(dir, "items", "biz-2", "punya-lain.png"), PNG);
    items.getOne.mockResolvedValue({ id: "item-1", image_url: "/uploads/items/biz-1/../biz-2/punya-lain.png" });

    await service.remove("biz-1", "item-1");

    expect(existsSync(join(dir, "items", "biz-2", "punya-lain.png"))).toBe(true);
    expect(prisma.item.update).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { image_url: null } });
  });

  it("menolak berkas bukan gambar, kosong, atau terlalu besar", async () => {
    await expect(service.upload("biz-1", "item-1", { buffer: Buffer.from("halo"), size: 4 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upload("biz-1", "item-1", undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upload("biz-1", "item-1", { buffer: PNG, size: MAX_ITEM_IMAGE_BYTES + 1 })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.item.update).not.toHaveBeenCalled();
  });

  it("tidak menulis berkas untuk produk bisnis lain", async () => {
    items.getOne.mockRejectedValue(new NotFoundException("Item tidak ditemukan"));

    await expect(service.upload("biz-1", "item-x", { buffer: PNG, size: PNG.length })).rejects.toBeInstanceOf(NotFoundException);
    expect(existsSync(join(dir, "items"))).toBe(false);
  });
});
