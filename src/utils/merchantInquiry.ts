import type { StoreSettings } from '../types/store';
import { toWhatsAppNumber, normalizeArabicDigits } from './digits';

export interface MerchantContactChannels {
  whatsappDigits: string;
  phoneDisplay: string;
  telHref: string;
  email: string;
  hasAnyDirectChannel: boolean;
}

export interface MerchantInquiryContext {
  storeName: string;
  searchQuery?: string;
  activeCategory?: string;
  customMessage?: string;
}

export interface MerchantInquiryLinks {
  message: string;
  whatsappUrl: string | null;
  telUrl: string | null;
  mailtoUrl: string | null;
}

export const QUICK_INQUIRY_PROMPTS = [
  'أبحث عن منتج معين ولم أجده في المتجر، هل يمكنكم توفيره؟',
  'أحتاج مساعدة سريعة في اختيار المنتج أو المقاس المناسب',
  'لدي استفسار عن التوصيل، التوفر، أو طلب كمية خاصة',
] as const;

/**
 * Extracts valid direct contact channels (WhatsApp, phone, email) from store settings.
 */
export function getMerchantContactChannels(
  settings: Partial<StoreSettings> | null | undefined
): MerchantContactChannels {
  const rawWhatsapp = (settings?.whatsappNumber || '').trim();
  const rawPhone = (settings?.supportPhone || '').trim();
  const rawEmail = (settings?.supportEmail || settings?.orderNotificationEmail || '').trim();

  const whatsappDigits = rawWhatsapp
    ? toWhatsAppNumber(rawWhatsapp)
    : rawPhone
    ? toWhatsAppNumber(rawPhone)
    : '';

  const normalizedPhoneDigits = normalizeArabicDigits(rawPhone || rawWhatsapp).replace(/[^\d+]/g, '');
  const telHref =
    normalizedPhoneDigits.replace(/\D/g, '').length >= 7
      ? `tel:${normalizedPhoneDigits.startsWith('+') ? normalizedPhoneDigits : `+${whatsappDigits || normalizedPhoneDigits}`}`
      : '';

  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : '';

  return {
    whatsappDigits,
    phoneDisplay: rawPhone || (whatsappDigits ? `+${whatsappDigits}` : ''),
    telHref,
    email,
    hasAnyDirectChannel: Boolean(whatsappDigits || telHref || email),
  };
}

/**
 * Builds a clear, friendly Arabic inquiry message pre-filled with the shopper's
 * custom message, unfound search query, or active category context.
 */
export function buildMerchantInquiryMessage(ctx: MerchantInquiryContext): string {
  const storeName = (ctx.storeName || 'المتجر').trim();
  const custom = (ctx.customMessage || '').trim();
  const query = (ctx.searchQuery || '').trim();
  const category =
    ctx.activeCategory && ctx.activeCategory !== 'all' ? ctx.activeCategory.trim() : '';

  if (custom) {
    return `مرحباً ${storeName}،\n${custom}`;
  }
  if (query) {
    return `مرحباً ${storeName}،\nأبحث عن «${query}» ولم أجده في المتجر، هل يتوفر لديكم أو يمكن توفيره؟`;
  }
  if (category) {
    return `مرحباً ${storeName}،\nلدي استفسار بخصوص قسم «${category}» وأبحث عن منتج محدد لم أجده.`;
  }
  return `مرحباً ${storeName}،\nأبحث عن منتج معين ولم أجده في المتجر، هل يمكنكم مساعدتي؟`;
}

/**
 * Builds direct action URLs (WhatsApp, Phone Call, Email) with encoded inquiry context.
 */
export function buildMerchantInquiryLinks(
  settings: Partial<StoreSettings> | null | undefined,
  ctx: MerchantInquiryContext
): MerchantInquiryLinks {
  const channels = getMerchantContactChannels(settings);
  const message = buildMerchantInquiryMessage(ctx);
  const storeName = (ctx.storeName || settings?.storeName || 'المتجر').trim();

  const whatsappUrl = channels.whatsappDigits
    ? `https://wa.me/${channels.whatsappDigits}?text=${encodeURIComponent(message)}`
    : null;

  const telUrl = channels.telHref || null;

  const mailtoUrl = channels.email
    ? `mailto:${channels.email}?subject=${encodeURIComponent(`استفسار عن منتج — ${storeName}`)}&body=${encodeURIComponent(message)}`
    : null;

  return {
    message,
    whatsappUrl,
    telUrl,
    mailtoUrl,
  };
}
