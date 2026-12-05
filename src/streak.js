'use strict';

/**
 * TikTok kombo hediyeleri (giftType = 1, ör. Gül) seri halinde gelir:
 * her basışta aynı hediye için repeatCount 1, 2, 3... diye artan yeni bir olay gelir,
 * seri bitince repeatEnd = true ile son bir olay daha gelir.
 *
 * Bu sınıf her olayda sadece ARTIŞI (delta) döndürür. Böylece oyun anında tepki verir
 * ama aynı hediye iki kez sayılmaz.
 */
class GiftStreakTracker {
  constructor({ ttlMs = 60_000 } = {}) {
    this.ttlMs = ttlMs;
    this.streaks = new Map(); // anahtar -> { count, at }
  }

  /**
   * @returns {number} oyuna uygulanacak hediye adedi (0 ise yeni bir şey yok)
   */
  push({ userId, giftId, groupId = '', streakable, repeatCount = 1, repeatEnd = false }, now = Date.now()) {
    const count = Math.max(1, Math.floor(Number(repeatCount) || 1));
    if (!streakable) return count;

    this.cleanup(now);
    const key = `${userId}|${giftId}|${groupId}`;
    const prev = this.streaks.get(key);

    // Önceki seriden küçük bir sayı geldiyse yeni bir seri başlamıştır (bitiş olayı kaybolmuş olabilir).
    const delta = !prev || count < prev.count ? count : count - prev.count;

    if (repeatEnd) this.streaks.delete(key);
    else this.streaks.set(key, { count, at: now });

    return delta;
  }

  cleanup(now = Date.now()) {
    for (const [key, s] of this.streaks) {
      if (now - s.at > this.ttlMs) this.streaks.delete(key);
    }
  }
}

module.exports = { GiftStreakTracker };
