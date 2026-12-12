// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { Body, Controller, Get, Header, Headers, HttpCode, Post } from '@nestjs/common';
import { AIService } from './ai.service';
import type { ChatReply } from './ai.service';
import { ViviChatDto } from './vivi.dto';
import { maskViviMessage, ViviSessions } from './vivi-sessions';

@Controller('ai')
export class AIController {
  constructor(private readonly aiService: AIService, private readonly sessions: ViviSessions) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status() {
    return { enabled: this.aiService.enabled() };
  }

  @Post('chat')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async chat(@Body() body: ViviChatDto, @Headers('authorization') authorization?: string): Promise<ChatReply> {
    return this.sessions.run(body.session_id, () => this.replyToSession(body, authorization));
  }

  private async replyToSession(body: ViviChatDto, authorization?: string): Promise<ChatReply> {
    const session = await this.sessions.open(body.session_id, authorization);
    const roomHistory = session.value.roomHistory || [];
    const message = maskViviMessage(body.message?.normalize('NFC')).replace(/\bb[eé]\s+b[oô]ng\b/gi, 'Vivi');
    const reply = await this.aiService.processChat({ ...body, message,
      state: session.value.state ?? (body.session_id ? undefined : body.state),
      choiceContext: session.value.choiceContext ?? (body.session_id ? undefined : body.choiceContext),
    }, authorization, undefined, roomHistory.at(-1));
    const results = reply.results?.baskets.length ? reply.results : undefined;
    const nextHistory = results && JSON.stringify(roomHistory.at(-1)) !== JSON.stringify(results)
      ? [...roomHistory, results].slice(-5) : roomHistory;
    await this.sessions.save(session.id, { owner: session.value.owner, state: reply.state,
      choiceContext: reply.choiceContext, roomHistory: nextHistory });
    return { ...reply, session_id: session.id, sessionExpired: session.expired || undefined,
      roomHistory: nextHistory, text: reply.text.replace(/\bVivi\b/g, 'bé Bông') };
  }
}
