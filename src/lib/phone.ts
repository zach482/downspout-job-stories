import { COMPANY } from "./constants";

export const DEFAULT_PHONE_DISPLAY = COMPANY.phoneDisplay;

export function nationalDigits(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

export function formatPhoneDisplay(input: string): string {
  const national = nationalDigits(input);
  if (national.length !== 10) return input.trim();
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
}

export function phoneE164(input: string): string {
  const national = nationalDigits(input);
  if (national.length === 10) return `+1${national}`;
  const digits = input.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

export function textBody(town?: string): string {
  const place = town?.trim() || "Rhode Island";
  return `Hi Downspout, I saw your work in ${place} and would like a quote.`;
}

export function phoneContact(input: string, town?: string) {
  const display = formatPhoneDisplay(input.trim() || DEFAULT_PHONE_DISPLAY);
  const e164 = phoneE164(display);
  return {
    display,
    e164,
    tel: `tel:${e164}`,
    sms: `sms:${e164}?&body=${encodeURIComponent(textBody(town))}`,
  };
}
