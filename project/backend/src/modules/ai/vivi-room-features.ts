import { foldViviText } from './vivi-search';

const FEATURE_ALIASES: Record<string, string> = {
  'huong bien': 'view bien', 'nhin ra bien': 'view bien', 'tam nhin ra bien': 'view bien', 'sea view': 'view bien',
  'huong nui': 'view nui', 'nhin ra nui': 'view nui', 'ban cong': 'ban cong', 'bon tam': 'bon tam',
  'ho suc': 'jacuzzi', 'bep': 'bep nho',
};

export function roomFeatureRequest(text: string) {
  const scoped = /\b(?:trong (?:cac )?(?:ket qua|gio phong|phuong an)|(?:ket qua|gio phong|phuong an) (?:vua gui|vua cho|o tren))\b/.test(text);
  const asked = /\bphong(?:\s+(?:nao|gi|trong))?\s+(?:co|voi)\s+(.+)$/.exec(text)?.[1]
    || /^(?:con |co )?((?:view|huong|nhin ra|ban cong|bon tam|bep|jacuzzi|ho suc|sea view)\b.+|jacuzzi|ban cong|bon tam)\s*$/.exec(text)?.[1]
    || /^(?:co|con)\s+(.+?)\s+khong[.!?\s]*$/.exec(text)?.[1];
  const label = asked?.replace(/(?:\s+(?:khong|nao|a|nhe|vay|the|gi))+[?!.\s]*$/, '').replace(/[?!.\s]+$/, '').trim();
  if (!label || /\b(?:gia|re hon|tot hon|rong hon|voucher|thanh toan|dat phong|bao nhieu|thu cung)\b/.test(label)) return;
  const terms = label.split(/\s+(?:va|kem|dong thoi co|co them)\s+/).map(term => term.replace(/^(?:co\s+)?(?:(?:bien the|tinh nang|dac diem)\s+)?/, '').trim())
    .filter(Boolean);
  if (!terms.length || terms.some(term => term.length > 60 || /\b(?:dich vu|may nguoi|ma pin|chinh sach|huy don)\b/.test(term))) return;
  return { terms, scoped };
}

export function matchesRoomFeatures(features: string[], terms: string[]): boolean {
  const names = features.map(foldViviText);
  return terms.every(term => term.split(/\s+hoac\s+/).some(alternative => {
    const name = FEATURE_ALIASES[alternative] || alternative;
    return names.some(feature => ` ${feature} `.includes(` ${name} `));
  }));
}
