// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { Body, Controller, Get, Header, Headers, HttpCode, Post } from '@nestjs/common';
import { AIService } from './ai.service';
import type { ChatReply } from './ai.service';
import { ViviChatDto } from './vivi.dto';

@Controller('ai')
export class AIController {
  constructor(private readonly aiService: AIService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status() {
    return { enabled: this.aiService.enabled() };
  }

  @Post('chat')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async chat(@Body() body: ViviChatDto, @Headers('authorization') authorization?: string): Promise<ChatReply> {
    const message = body.message?.normalize('NFC').replace(/\bb[eé]\s+b[oô]ng\b/gi, 'Vivi');
    const reply = await this.aiService.processChat({ ...body, message }, authorization);
    return { ...reply, text: reply.text.replace(/\bVivi\b/g, 'bé Bông') };
  }
}
