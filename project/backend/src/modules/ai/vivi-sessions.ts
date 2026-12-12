import { createHash, randomUUID } from 'node:crypto';
import { ConflictException, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { ChatReply } from './ai.service';
import type { ViviSearchState } from './vivi.dto';

const TTL_SECONDS = 20 * 60;
const LOCAL_LIMIT = 1000;

type ChatSession = {
  owner: string;
  state?: ViviSearchState;
  choiceContext?: 'tourism';
  roomHistory?: NonNullable<ChatReply['results']>[];
};

export function maskViviMessage(message = ''): string {
  return message
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, '[email ẩn]')
    .replace(/(?<![\d/])(?:\d{12}|\d{4}([ .])\d{4}\1\d{4}|\d{3}([ .])\d{3}\2\d{3}\2\d{3})(?![\d/])/g, '[CCCD ẩn]')
    .replace(/(?<![\d/])(?:\+?84[ .-]?|0[ .-]?)(?:2(?:[ .-]?\d){9}|[35789](?:[ .-]?\d){8})(?![\d/])/g, '[SĐT ẩn]');
}

@Injectable()
export class ViviSessions implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly local = new Map<string, { value: ChatSession; expiresAt: number }>();
  private readonly active = new Set<string>();
  private readonly logger = new Logger(ViviSessions.name);

  constructor(config: ConfigService) {
    this.redis = new Redis(config.get<string>('REDIS_URL', 'redis://127.0.0.1:6379'), {
      lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 0, connectTimeout: 500, commandTimeout: 600,
    });
    this.redis.on('error', () => {});
    void this.redis.connect().catch(() => {});
  }

  onModuleDestroy() { this.redis.disconnect(); }

  async run<T>(id: string | undefined, response: () => Promise<T>): Promise<T> {
    if (!id) return response();
    if (this.active.has(id)) throw new ConflictException('Bé Bông đang trả lời tin nhắn trước. Bạn thử lại nhé.');
    this.active.add(id);
    try { return await response(); } finally { this.active.delete(id); }
  }

  private owner(authorization?: string): string {
    return authorization ? createHash('sha256').update(authorization).digest('hex') : 'anonymous';
  }

  async open(id?: string, authorization?: string) {
    const owner = this.owner(authorization);
    if (id) {
      const item = this.local.get(id);
      if (item && item.expiresAt <= Date.now()) this.local.delete(id);
      let saved = item && item.expiresAt > Date.now() ? item.value : undefined;
      try {
        if (this.redis.status === 'ready') {
          const raw = await this.redis.get('vivi:session:' + id);
          if (raw) saved = JSON.parse(raw) as ChatSession;
        }
      } catch {
        this.logger.debug('Vivi session cache unavailable; using process memory.');
      }
      if (saved?.owner === owner) return { id, value: saved, expired: false };
    }
    return { id: randomUUID(), value: { owner } as ChatSession, expired: Boolean(id) };
  }

  async save(id: string, value: ChatSession) {
    const expiresAt = Date.now() + TTL_SECONDS * 1000;
    this.local.delete(id);
    this.local.set(id, { value, expiresAt });
    if (this.local.size > LOCAL_LIMIT) this.local.delete(this.local.keys().next().value);
    try {
      if (this.redis.status === 'ready') await this.redis.set('vivi:session:' + id, JSON.stringify(value), 'EX', TTL_SECONDS);
    } catch {
      this.logger.debug('Vivi session cache write unavailable; session retained in process memory.');
    }
  }
}
