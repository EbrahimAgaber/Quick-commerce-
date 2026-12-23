import { describe, it, expect } from 'vitest';
import { detectUserAgentFlags } from './pwaManager';

describe('pwaManager.detectUserAgentFlags', () => {
  it('detects iPhone Safari properly', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    expect(detectUserAgentFlags(ua, 5)).toEqual({
      isIos: true,
      isIosSafari: true,
      isInAppBrowser: false,
    });
  });

  it('detects iOS Instagram in-app browser as non-Safari in-app webview', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 324.0.0.15.90';
    expect(detectUserAgentFlags(ua, 5)).toEqual({
      isIos: true,
      isIosSafari: false,
      isInAppBrowser: true,
    });
  });

  it('detects iPadOS desktop-class UA via touch points', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
    expect(detectUserAgentFlags(ua, 5)).toEqual({
      isIos: true,
      isIosSafari: true,
      isInAppBrowser: false,
    });
  });

  it('detects Android Chrome as non-iOS and non-in-app', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36';
    expect(detectUserAgentFlags(ua, 5)).toEqual({
      isIos: false,
      isIosSafari: false,
      isInAppBrowser: false,
    });
  });
});
