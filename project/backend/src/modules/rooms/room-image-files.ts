import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { EntityManager } from 'typeorm';

export const maxRoomImageBytes = 5 * 1024 * 1024;
export const maxRoomImageFiles = 6;
export const roomImageMultipartLimits = { fileSize: maxRoomImageBytes, files: maxRoomImageFiles, fields: 1, fieldSize: 32 * 1024 };

export interface IncomingRoomImage {
  buffer: Buffer;
}

export interface UploadedRoomImage {
  key: string;
  mime: string;
  url: string;
  buffer: Buffer;
}

function imageMime(buffer: Buffer): string {
  if (buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    && buffer.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    && buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9) return 'image/jpeg';
  if (buffer.length >= 20 && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.readUInt32LE(4) + 8 === buffer.length && buffer.toString('ascii', 8, 12) === 'WEBP'
    && ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16))) return 'image/webp';
  throw new BadRequestException('Chọn ảnh JPG, PNG hoặc WebP hợp lệ.');
}

export function prepareRoomImageUploads(files: IncomingRoomImage[] | undefined, origin: string) {
  if (!files?.length) return [];
  const total = files.reduce((sum, file) => sum + file.buffer.length, 0);
  if (total > 15 * 1024 * 1024) throw new PayloadTooLargeException('Tổng dung lượng ảnh mới tối đa 15 MB mỗi lần lưu.');
  const images = new Map<string, UploadedRoomImage>();
  for (const { buffer } of files) {
    const mime = imageMime(buffer);
    const key = createHash('sha256').update(buffer).digest('hex');
    const url = new URL(`/api/room-type-images/${key}`, origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.length > 255) {
      throw new BadRequestException('Địa chỉ công khai của ảnh chưa được cấu hình đúng.');
    }
    images.set(key, { key, mime, url: url.href, buffer });
  }
  return [...images.values()];
}

export function parseRoomTypeImagePayload<T extends object>(body: T | { payload: string }): T {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Thông tin loại phòng không hợp lệ.');
  if (!('payload' in body)) return body;
  try {
    const payload: unknown = JSON.parse(body.payload);
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) return payload as T;
  } catch {}
  throw new BadRequestException('Thông tin loại phòng không hợp lệ.');
}

export async function storeRoomImageUploads(manager: EntityManager, uploads: UploadedRoomImage[]) {
  for (const { key, mime, buffer } of uploads) {
    await manager.query(`INSERT INTO room_image_files (storage_key, mime_type, content) VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE storage_key = room_image_files.storage_key`, [key, mime, buffer]);
  }
}
