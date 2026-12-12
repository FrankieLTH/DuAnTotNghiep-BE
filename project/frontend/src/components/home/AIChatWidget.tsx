// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { FormEvent, useEffect, useRef, useState } from 'react';
import type { SearchParams } from '../../services/dataService';
import { getCustomerToken, subscribeCustomerSession } from '../../services/customerSession';
import type { SessionScope } from '../../services/customerSession';
import { formatStayTime, vietnamLocalTime, ViviBudgetCard, ViviItineraryCard, ViviStayForm } from './ViviItinerary';
import type { ViviBudgetEstimate, ViviItinerary, ViviStayTimes, ViviTourPreferences } from './ViviItinerary';
import { viviCardsMissing } from './vivi-room-cards';
import './BeBongChat.css';

interface ChatState {
  step: 'budget' | 'dates' | 'confirm_dates' | 'guests' | 'ages' | 'ready' | 'complete';
}

type Action = 'start' | 'alternate' | 'confirm_dates' | 'retry' | 'start_itinerary' | 'manual_itinerary';
type Mood = 'idle' | 'thinking' | 'happy' | 'serious' | 'angry';

interface BookingChoice extends ViviStayTimes {
  id: number;
  code: string;
  apartment?: string;
}

interface ChatReply {
  text: string;
  mood?: 'idle' | 'happy' | 'serious' | 'angry';
  state?: ChatState;
  session_id?: string;
  sessionExpired?: boolean;
  roomHistory?: Array<NonNullable<ChatReply['results']>>;
  bookingSearch?: SearchParams;
  roomVariants?: Array<{ key: string; apartmentName?: string; roomTypeName: string; features: string[]; availableCount: number }>;
  choiceContext?: 'tourism';
  retry?: boolean;
  needsStay?: boolean;
  forgetBookingContext?: boolean;
  bookingOptions?: BookingChoice[];
  itinerary?: ViviItinerary;
  itineraryPreferences?: ViviTourPreferences;
  results?: {
    params: SearchParams;
    count: number;
    baskets: Array<{
      id: string;
      apartmentId?: number;
      apartmentName?: string;
      totalPrice: number;
      totalRooms: number;
      rooms: Array<{ name: string; quantity: number }>;
      alternative?: string;
      budget?: ViviBudgetEstimate;
      itinerary?: ViviItinerary;
    }>;
  };
}

interface ChatMessage {
  sender: 'guest' | 'vivi';
  text: string;
  reply?: ChatReply;
  scope?: SessionScope;
}

interface ChatWidgetProps {
  onSearch: (params: SearchParams) => void;
  onBrowseRooms: () => void;
  onLookup: () => void;
  onAvailabilityChange: (enabled: boolean) => void;
  tripRequest?: { request: number; id: number; scope: SessionScope };
}

const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const avatarRoot = `${import.meta.env.BASE_URL}be-bong/`;
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const viviSessionKey = 'vivi_chat_session_id';
function savedViviSession() {
  try { return sessionStorage.getItem(viviSessionKey) || undefined; } catch { return undefined; }
}
const greeting: ChatMessage = {
  sender: 'vivi',
  text: 'Chào bạn! Bé Bông có thể tìm phòng, xem voucher hoặc lên lịch đi chơi ở Vũng Tàu.',
};
const moodLabels: Record<Mood, string> = {
  idle: 'Sẵn sàng', thinking: 'Suy nghĩ', happy: 'Vui vẻ', serious: 'Nghiêm túc', angry: 'Hờn nhẹ',
};
const privateReply = (reply?: ChatReply) => Boolean(reply?.bookingOptions?.length || reply?.itinerary?.fromBooking);
const publicMessages = (messages: ChatMessage[]) => messages.filter(message => !privateReply(message.reply));

function BeBongAvatar({ mood, className = '' }: { mood: Mood; className?: string }) {
  return (
    <span aria-hidden="true" className={`be-bong-avatar ${className}`} data-mood={mood}>
      <img src={`${avatarRoot}${mood === 'idle' ? 'happy' : mood}.webp`} alt="" />
    </span>
  );
}

export function AIChatWidget({ onSearch, onBrowseRooms, onLookup, onAvailabilityChange, tripRequest }: ChatWidgetProps) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([greeting]);
  const [state, setState] = useState<ChatState>();
  const [roomHistory, setRoomHistory] = useState<NonNullable<ChatReply['roomHistory']>>([]);
  const chatSession = useRef(savedViviSession());
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reaction, setReaction] = useState<Exclude<Mood, 'thinking'>>('idle');
  const inFlight = useRef<AbortController | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const previousToken = useRef<string | null>(null);
  const sessionEpoch = useRef(0);
  const handledTrip = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiBase}/ai/status`, { credentials: 'omit', signal: controller.signal })
      .then(async response => {
        if (response.ok && !controller.signal.aborted) {
          const status = await response.json();
          if (!controller.signal.aborted) {
            setEnabled(status.enabled === true);
            onAvailabilityChange(status.enabled === true);
          }
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      inFlight.current?.abort();
    };
  }, [onAvailabilityChange]);

  useEffect(() => subscribeCustomerSession(() => {
    sessionEpoch.current += 1;
    previousToken.current = null;
    setMessages(publicMessages);
    chatSession.current = undefined;
    try { sessionStorage.removeItem(viviSessionKey); } catch {}
    setState(undefined);
    setRoomHistory([]);
  }), []);

  useEffect(() => {
    if (!enabled || !tripRequest || handledTrip.current === tripRequest.request || busy) return;
    handledTrip.current = tripRequest.request;
    setOpen(true);
    void send('Lên lịch đi chơi cho đơn này', 'start_itinerary', { bookingId: tripRequest.id, scope: tripRequest.scope });
  }, [enabled, tripRequest, busy]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!enabled) return;
    for (const mood of ['thinking', 'serious', 'angry']) {
      const image = new Image();
      image.src = `${avatarRoot}${mood}.webp`;
    }
  }, [enabled]);

  useEffect(() => {
    if (reaction === 'idle') return;
    const timeout = window.setTimeout(() => setReaction('idle'), 2400);
    return () => window.clearTimeout(timeout);
  }, [reaction]);

  useEffect(() => {
    const list = messagesRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, open, busy, expanded]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }

  function resetChat() {
    const controller = inFlight.current;
    inFlight.current = null;
    controller?.abort();
    if (tripRequest) handledTrip.current = tripRequest.request;
    setMessages([greeting]);
    chatSession.current = undefined;
    try { sessionStorage.removeItem(viviSessionKey); } catch {}
    setState(undefined);
    setRoomHistory([]);
    setDraft('');
    setBusy(false);
    setFailed(false);
    setReaction('idle');
    inputRef.current?.focus({ preventScroll: true });
  }

  function append(message: ChatMessage) {
    setMessages(previous => [...previous.slice(-29), message]);
  }

  async function send(message: string, action?: Action, options: {
    bookingId?: number; scope?: SessionScope; stay?: ViviStayTimes; preferences?: ViviTourPreferences;
  } = {}) {
    if (inFlight.current || (!message && !action)) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setFailed(false);
    setReaction('idle');
    setDraft('');
    const accountToken = !options.scope ? getCustomerToken('account') : null;
    const scope = options.scope ?? (accountToken ? 'account' : 'lookup');
    const token = accountToken || getCustomerToken(scope);
    if (action !== 'manual_itinerary' && token !== previousToken.current) {
      sessionEpoch.current += 1;
      setMessages(publicMessages);
      previousToken.current = token;
    }
    const epoch = sessionEpoch.current;
    if (message) append({ sender: 'guest', text: message });
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${apiBase}/ai/chat`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          message, action, session_id: chatSession.current,
          state: chatSession.current ? undefined : state,
          bookingId: options.bookingId, stay: options.stay, preferences: options.preferences,
          choiceContext: action || chatSession.current ? undefined : messages[messages.length - 1]?.reply?.choiceContext,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Vivi request failed');
      const reply: ChatReply = await response.json();
      if (inFlight.current !== controller) return;
      if (!reply.text) throw new Error('Vivi response has no message');
      if (epoch !== sessionEpoch.current) return;
      if (reply.session_id) {
        chatSession.current = reply.session_id;
        try { sessionStorage.setItem(viviSessionKey, reply.session_id); } catch {}
      }
      if (reply.sessionExpired) reply.text = `Phiên chat trước đã hết hạn. ${reply.text}`;
      const baskets = Array.isArray(reply.results?.baskets)
        ? reply.results.baskets.filter(item => item && Array.isArray(item.rooms)) : [];
      if (reply.results) reply.results = { ...reply.results, baskets };
      if (viviCardsMissing(reply.text, reply.results?.count || 0, baskets.length)) {
        reply.text = 'Bé Bông chưa nhận được danh sách phòng. Bạn có thể kiểm tra lại hoặc mở bộ lọc phòng.';
        reply.retry = true;
        reply.results = undefined;
      }
      if (reply.forgetBookingContext) setMessages(publicMessages);
      setState(reply.state);
      if (reply.roomHistory) setRoomHistory(reply.roomHistory);
      const isWaiting = reply.needsStay || reply.bookingOptions?.length
        || (reply.state && !['ready', 'complete'].includes(reply.state.step));
      const needsAttention = reply.retry || reply.results?.count === 0;
      setReaction(reply.mood ?? (needsAttention ? 'serious' : isWaiting ? 'idle' : 'happy'));
      append({ sender: 'vivi', text: reply.text, reply, scope: token ? scope : undefined });
    } catch {
      if (inFlight.current === controller) {
        setFailed(true);
        setReaction('serious');
        append({ sender: 'vivi', text: 'Bé Bông chưa kết nối được. Bạn có thể thử gửi lại hoặc mở bộ lọc phòng.' });
        if (!action) setDraft(message);
      }
    } finally {
      window.clearTimeout(timeout);
      if (inFlight.current === controller) {
        inFlight.current = null;
        setBusy(false);
      }
    }
  }

  function adjustPlan(itinerary: ViviItinerary, scope: SessionScope | undefined,
    preferences: ViviTourPreferences, message = 'Xếp lại lịch đi chơi',
  ) {
    if (itinerary.fromBooking) {
      return send(message, 'start_itinerary', { bookingId: itinerary.bookingId, scope, preferences });
    }
    return send(message, 'manual_itinerary', {
      stay: { checkIn: vietnamLocalTime(itinerary.checkIn), checkOut: vietnamLocalTime(itinerary.checkOut) },
      preferences,
    });
  }

  const latestItinerary = [...messages].reverse().find(entry => entry.reply?.itinerary);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    const latest = messages[messages.length - 1]?.reply;
    const times = message.match(/(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?:T|\s+)\d{1,2}[:h]\d{2}/gi);
    if (latest?.needsStay && times?.length === 2) {
      void send(message, 'manual_itinerary', { preferences: latest.itineraryPreferences });
      return;
    }
    const folded = message.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
    const allPlaces = /\b(?:(?:thich|chon|lay|me|di|ghe|tham quan)\s+(?:het|tat ca|tat tan tat|ca hai|ca ba)|ca (?:hai|ba|bon) (?:deu thich|cai luon)|muc nao (?:minh )?cung (?:thich|muon ghe)|chon giup (?:minh|toi|em))\b/.test(folded);
    const visitEdit = /\b(?:uu tien|ghe|them|bo(?: qua)?|khong (?:di|ghe|tham quan))\s+(?:bai (?:truoc|sau|dua)|bach dinh|(?:ngon )?hai dang|(?:mui )?nghinh phong)\b/.test(folded);
    const timeEdit = /\b(?:xep lai|dieu chinh lich|buoi (?:sang|chieu|toi)|(?:ngay|sang|chieu|toi) mai|chi di ngay|moi (?:diem|cho|noi)\s+\d|ve(?: lai)? (?:truoc|luc)|bat dau(?: di)? luc|khoi hanh|\d{1,2}\s*diem|tu\s+\d|\d{1,2}(?:h|:)\d{0,2}\s*[-–])/.test(folded);
    if (latest?.itinerary && latestItinerary && (visitEdit || timeEdit || allPlaces) && times?.length !== 2 && !/\b(?:don khac|chuyen khac|lich moi)\b/.test(folded)) {
      void adjustPlan(latest.itinerary, latestItinerary.scope, latest.itinerary.preferences, message);
      return;
    }
    void send(message);
  }

  if (!enabled) return null;

  const mood = busy ? 'thinking' : reaction;
  const hint = state?.step === 'budget' ? 'Ví dụ: 2 triệu đồng'
    : state?.step === 'guests' ? 'Ví dụ: 2 người lớn, 1 trẻ em'
    : state?.step === 'ages' ? 'Ví dụ: 2 bé 5 tuổi, 1 bé 8 tuổi'
    : state?.step === 'dates' || state?.step === 'confirm_dates' ? 'Ví dụ: 21/12 đến 22/12'
    : 'Nhắn cho bé Bông…';

  return (
    <div className="be-bong-widget font-sans">
      {!open ? (
        <button
          ref={triggerRef}
          type="button"
          aria-label="Mở bé Bông"
          onClick={() => setOpen(true)}
          className="be-bong-launcher"
        >
          <span className="be-bong-launcher-label">
            <strong>Hỏi bé Bông</strong>
            <span>{moodLabels[mood]}</span>
          </span>
          <span className="be-bong-launcher-portrait">
            <BeBongAvatar mood={mood} />
            <span className="be-bong-online" aria-hidden="true" />
          </span>
        </button>
      ) : (
        <section
          aria-label="Trò chuyện với bé Bông"
          className="be-bong-panel"
          data-expanded={expanded}
          onKeyDown={event => { if (event.key === 'Escape') close(); }}
        >
          <header className="be-bong-header">
            <div className="be-bong-identity">
              <BeBongAvatar mood={mood} className="be-bong-header-avatar" />
              <div className="min-w-0">
                <div className="be-bong-title">
                  <h2>bé Bông</h2>
                  <span className="be-bong-mood" data-mood={mood}>{moodLabels[mood]}</span>
                </div>
                <p>Trợ lý Đồi Bông Gòn</p>
              </div>
            </div>
            <div className="be-bong-controls">
              <button type="button" aria-label="Đặt lại cuộc trò chuyện" title="Đặt lại" onClick={resetChat}>
                <span aria-hidden="true">↺</span>
              </button>
              <button type="button" aria-pressed={expanded} aria-label={expanded ? 'Thu gọn' : 'Mở rộng'}
                title={expanded ? 'Thu gọn' : 'Mở rộng'} onClick={() => setExpanded(value => !value)}>
                <span aria-hidden="true">{expanded ? '↙' : '↗'}</span>
              </button>
              <button type="button" onClick={close} aria-label="Đóng bé Bông" title="Đóng">
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </header>
          <div ref={messagesRef} role="log" aria-label="Tin nhắn" className="be-bong-messages">
            {messages.map((entry, index) => {
              const { sender, text, reply, scope } = entry;
              return (
                <div key={index} className="be-bong-row" data-sender={sender}>
                  {sender === 'vivi' && <BeBongAvatar mood={reply?.mood ?? 'idle'} />}
                  <div className="be-bong-message-body">
                    <p className="be-bong-bubble">{text}</p>
                    {!!reply?.roomVariants?.length && <ul aria-label="Biến thể phòng phù hợp" className="mt-2 space-y-2 text-sm">
                      {reply.roomVariants.map(variant => <li key={variant.key} className="rounded-xl border border-[#E8DFD1] bg-white px-3 py-2 text-[#3E2C23]">
                        <p className="font-semibold">{variant.roomTypeName}</p>
                        <p className="text-xs">{variant.apartmentName || 'Đồi Bông Gòn'} · Còn {variant.availableCount} phòng</p>
                        <p className="text-xs">{variant.features.join(' · ')}</p>
                      </li>)}
                    </ul>}
                    {reply?.bookingSearch && <button type="button" className="mt-2 rounded-lg border border-[#A74A2A] px-3 py-1.5 text-xs font-semibold text-[#883C23]"
                      onClick={() => { onSearch(reply.bookingSearch!); close(); }}>Xem phòng và tiếp tục đặt</button>}
                    {!!reply?.results?.baskets?.length && (
                      <div className="mt-2 space-y-2 text-sm">
                        {reply.results.baskets.map((basket, basketIndex) => (
                          <article key={basket.id} className="rounded-xl border border-[#E8DFD1] bg-white px-3 py-2 text-[#3E2C23]">
                            <p className="font-semibold">{basket.apartmentName || 'Đồi Bông Gòn'} · {basket.totalRooms} phòng</p>
                            {basket.rooms.map(({ name, quantity }, roomIndex) => (
                              <p key={roomIndex} className="text-xs">{quantity} × {name}</p>
                            ))}
                            {!basket.budget && <p className="mt-1 font-semibold">{currency.format(basket.totalPrice)}</p>}
                            {basket.alternative && <p className="text-xs">{basket.alternative}</p>}
                            {basket.budget && (
                              <>
                                <ViviBudgetCard budget={basket.budget} />
                                {basket.itinerary && (
                                  <details className="mt-2" open={basketIndex === 0}>
                                    <summary className="cursor-pointer text-xs font-semibold text-[#883C23]">Lịch đi chơi của phương án này</summary>
                                    <ViviItineraryCard itinerary={basket.itinerary} />
                                  </details>
                                )}
                              </>
                            )}
                            <button type="button" className="mt-2 rounded-lg border border-[#A74A2A] px-3 py-1.5 text-xs font-semibold text-[#883C23]"
                                  onClick={() => {
                                    onSearch({ ...reply.results!.params, branchId: basket.apartmentId ?? reply.results!.params.branchId,
                                      rooms: basket.totalRooms, autoRooms: false });
                                    close();
                                  }}>
                                  Xem phòng theo phương án này
                                </button>
                          </article>
                        ))}
                        {!reply.results.baskets.some(basket => basket.budget) && <button
                          type="button"
                          className="rounded-lg border border-[#A74A2A] px-3 py-1.5 text-xs font-semibold text-[#883C23]"
                          onClick={() => { onSearch(reply.results!.params); close(); }}
                        >
                          Xem kết quả trên website
                        </button>}
                      </div>
                    )}
                    {reply?.itinerary && (
                      <ViviItineraryCard itinerary={reply.itinerary} busy={busy}
                        onAdjust={entry === latestItinerary ? preferences => void adjustPlan(reply.itinerary!, scope, preferences) : undefined} />
                    )}
                    {reply?.bookingOptions && index === messages.length - 1 && (
                      <div className="mt-2 space-y-2">
                        {reply.bookingOptions.map(booking => (
                          <button key={booking.id} type="button" disabled={busy}
                            className="block w-full rounded-xl border border-[#E8DFD1] bg-white px-3 py-2 text-left text-xs text-[#3E2C23] hover:border-[#A74A2A]"
                            onClick={() => void send('Lên lịch cho đơn đã chọn', 'start_itinerary', {
                              bookingId: booking.id, scope, preferences: reply.itineraryPreferences,
                            })}>
                            <span className="block font-semibold">{booking.code}{booking.apartment ? ` · ${booking.apartment}` : ''}</span>
                            <span>{formatStayTime(booking.checkIn)} – {formatStayTime(booking.checkOut)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {reply?.needsStay && index === messages.length - 1 && (
                      <ViviStayForm busy={busy}
                        onPlan={stay => void send('Dùng giờ lưu trú đã nhập', 'manual_itinerary', {
                          stay, preferences: reply.itineraryPreferences,
                        })}
                        onLookup={() => { onLookup(); close(); }} />
                    )}
                  </div>
                </div>
              );
            })}
            {busy && (
              <div className="be-bong-row" data-sender="vivi">
                <BeBongAvatar mood="thinking" />
                <div className="be-bong-typing" role="status">
                  <span className="sr-only">Bé Bông đang suy nghĩ…</span>
                  <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
                </div>
              </div>
            )}
          </div>
          <footer className="be-bong-footer">
            {roomHistory.length > 1 && <details className="mb-2 text-xs text-[#69432e]">
              <summary className="cursor-pointer font-semibold">So sánh {roomHistory.length} nhóm phòng đã xem</summary>
              <div className="mt-1 max-h-36 space-y-2 overflow-auto">
                {roomHistory.map((group, index) => <div key={index} className="rounded-md bg-white px-2 py-1">
                  <p className="font-semibold">Nhóm {index + 1} · {group.params.checkIn} – {group.params.checkOut} · {group.params.adults} lớn, {group.params.children} trẻ</p>
                  {group.baskets.map(basket => <button key={basket.id} type="button" className="block text-left underline"
                    onClick={() => { onSearch({ ...group.params, branchId: basket.apartmentId ?? group.params.branchId,
                      rooms: basket.totalRooms, autoRooms: false }); close(); }}>
                    {basket.apartmentName || 'Đồi Bông Gòn'} · {basket.totalRooms} phòng · {currency.format(basket.totalPrice)}
                  </button>)}
                </div>)}
              </div>
            </details>}
            <div className="be-bong-shortcuts">
              {(!state || state.step === 'complete' || messages[messages.length - 1]?.reply?.results?.count === 0) && (
                <button type="button" disabled={busy} onClick={() => void send(state ? 'Tìm phòng khác' : 'Tìm phòng', state ? 'alternate' : 'start')}>
                  {state ? 'Tìm phòng khác' : 'Tìm phòng'}
                </button>
              )}
              <button type="button" disabled={busy}
                onClick={() => void send('Lên lịch đi chơi', 'start_itinerary')}>
                Lên lịch đi chơi
              </button>
              <button type="button" disabled={busy}
                onClick={() => void send('Còn voucher nào không?')}>
                Voucher
              </button>
              {state?.step === 'confirm_dates' && (
                <button type="button" disabled={busy} onClick={() => void send('Xác nhận ngày', 'confirm_dates')}>
                  Xác nhận ngày
                </button>
              )}
              {messages[messages.length - 1]?.reply?.retry && (
                <button type="button" disabled={busy} onClick={() => void send('Thử lại', 'retry')}>
                  Thử lại
                </button>
              )}
              {(failed || messages[messages.length - 1]?.reply?.retry) && (
                <button type="button" onClick={() => { onBrowseRooms(); close(); }}>
                  Mở bộ lọc phòng
                </button>
              )}
            </div>
            <form onSubmit={submit} className="be-bong-form">
              <input
                ref={inputRef}
                aria-label="Tin nhắn cho bé Bông"
                aria-describedby="be-bong-disclaimer"
                placeholder={hint}
                maxLength={500}
                value={draft}
                onChange={event => setDraft(event.target.value)}
              />
              <button type="submit" disabled={busy || !draft.trim()}>
                Gửi
              </button>
            </form>
            <p id="be-bong-disclaimer" className="be-bong-disclaimer">AI có thể mắc sai sót. Đừng gửi email, số điện thoại hoặc CCCD.</p>
          </footer>
        </section>
      )}
    </div>
  );
}
