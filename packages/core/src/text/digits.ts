/**
 * Where the ten digits begin in each script that a phone may type numbers in: Arabic, Persian, the scripts of India, Thai, Lao,
 * Burmese and Khmer, and the wide ones of East Asia.
 */
const ZEROS = [
  0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0x1040, 0x17e0, 0xff10,
];

/** The number keys type the digits of the language a phone is set to, and everything that reads a number knows only 0 to 9. */
export function plainDigits(text: string): string {
  return text.replace(/[\u0660-\uff19]/g, (sign) => {
    const code = sign.charCodeAt(0);
    const zero = ZEROS.find((first) => code >= first && code < first + 10);
    return zero === undefined ? sign : String(code - zero);
  });
}
