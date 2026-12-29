import { describe, it, expect } from 'vitest';
import {
  getMerchantContactChannels,
  buildMerchantInquiryMessage,
  buildMerchantInquiryLinks,
  QUICK_INQUIRY_PROMPTS,
} from './merchantInquiry';

describe('merchantInquiry helpers', () => {
  it('normalizes Saudi WhatsApp, phone, and email channels cleanly', () => {
    const channels = getMerchantContactChannels({
      whatsappNumber: '055 123 4567',
      supportPhone: '+966 55 123 4567',
      supportEmail: 'help@store.sa',
    });

    expect(channels.whatsappDigits).toBe('966551234567');
    expect(channels.telHref).toBe('tel:+966551234567');
    expect(channels.email).toBe('help@store.sa');
    expect(channels.hasAnyDirectChannel).toBe(true);
  });

  it('handles missing contact channels gracefully without throwing', () => {
    const channels = getMerchantContactChannels({
      whatsappNumber: '',
      supportPhone: '',
      supportEmail: 'not-an-email',
    });

    expect(channels.whatsappDigits).toBe('');
    expect(channels.telHref).toBe('');
    expect(channels.email).toBe('');
    expect(channels.hasAnyDirectChannel).toBe(false);
  });

  it('prefills inquiry message with shopper search query or category context', () => {
    const searchMsg = buildMerchantInquiryMessage({
      storeName: 'متجر أورورا',
      searchQuery: 'ساعة رولكس ذهبية',
    });
    expect(searchMsg).toContain('متجر أورورا');
    expect(searchMsg).toContain('ساعة رولكس ذهبية');

    const catMsg = buildMerchantInquiryMessage({
      storeName: 'متجر أورورا',
      activeCategory: 'عطور ومستحضرات',
    });
    expect(catMsg).toContain('عطور ومستحضرات');

    const customMsg = buildMerchantInquiryMessage({
      storeName: 'متجر أورورا',
      searchQuery: 'ساعة',
      customMessage: 'هل يوجد توصيل اليوم للدمام؟',
    });
    expect(customMsg).toContain('هل يوجد توصيل اليوم للدمام؟');
  });

  it('builds properly encoded wa.me, tel, and mailto URLs', () => {
    const links = buildMerchantInquiryLinks(
      {
        storeName: 'متجر النخبة',
        whatsappNumber: '0509876543',
        supportPhone: '+966509876543',
        supportEmail: 'sales@elite.sa',
      },
      {
        storeName: 'متجر النخبة',
        searchQuery: 'عسل سدر 3 كيلو',
      }
    );

    expect(links.whatsappUrl).toMatch(/^https:\/\/wa\.me\/966509876543\?text=/);
    expect(decodeURIComponent(links.whatsappUrl || '')).toContain('عسل سدر 3 كيلو');
    expect(links.telUrl).toBe('tel:+966509876543');
    expect(links.mailtoUrl).toMatch(/^mailto:sales@elite\.sa\?subject=/);
    expect(QUICK_INQUIRY_PROMPTS.length).toBeGreaterThanOrEqual(3);
  });
});
