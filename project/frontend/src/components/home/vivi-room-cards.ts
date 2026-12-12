export function viviCardsMissing(text: string, count: number, cards: number): boolean {
  return !cards && (count > 0
    || /(?:tìm thấy|tìm được).{0,70}(?:phương án|giỏ phòng).{0,90}(?:bên dưới|thẻ phòng)/i.test(text));
}
