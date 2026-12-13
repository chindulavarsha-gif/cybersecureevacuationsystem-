/**
 * Authenticated Emergency Update Mechanism using HMAC-SHA256.
 * Prevents forged, tampered, or replayed route-update messages from altering
 * evacuation routes while maintaining a verified last-known-good state.
 */

const crypto = require('crypto');

class EmergencyMessageAuthenticator {
  constructor(secretKey = 'CYBERSECURE-EVAC-MASTER-HMAC-KEY-2026') {
    this.secretKey = secretKey;
    this.seenNonces = new Set();
    this.trustedState = new Map(); // targetId -> latest authenticated payload
    this.auditLog = [];
    this.stats = {
      totalReceived: 0,
      accepted: 0,
      rejectedInvalidHmac: 0,
      rejectedReplay: 0,
      rejectedMalformed: 0
    };
  }

  canonicalSerialize(payload) {
    return JSON.stringify({
      msgId: payload.msgId,
      tick: payload.tick,
      nonce: payload.nonce,
      issuer: payload.issuer,
      action: payload.action,
      targetType: payload.targetType,
      targetId: payload.targetId,
      value: payload.value,
      reason: payload.reason || ''
    });
  }

  signUpdate(payload) {
    const body = this.canonicalSerialize(payload);
    const hmacTag = crypto
      .createHmac('sha256', this.secretKey)
      .update(body)
      .digest('hex');
    return {
      payload: { ...payload },
      hmacTag,
      isForgedSimulated: false
    };
  }

  /**
   * Simulates an attacker forging or tampering with an emergency route update.
   * Attack modes: 'forged_tag', 'tampered_payload', 'replay', 'wrong_key'
   */
  createForgedUpdate(payload, attackMode = 'forged_tag') {
    const legitimate = this.signUpdate(payload);
    if (attackMode === 'tampered_payload') {
      // Attacker modifies target or value after signing
      const tampered = {
        ...legitimate,
        payload: {
          ...legitimate.payload,
          action: payload.action === 'BLOCK' ? 'OPEN_UNSAFE' : 'BLOCK',
          value: payload.value === 'SAFE' ? 'HAZARD_DIVERT' : 'CLEAR'
        },
        isForgedSimulated: true,
        attackMode
      };
      return tampered;
    }
    if (attackMode === 'wrong_key') {
      const badTag = crypto
        .createHmac('sha256', 'ATTACKER-UNKNOWN-KEY')
        .update(this.canonicalSerialize(payload))
        .digest('hex');
      return {
        payload: { ...payload },
        hmacTag: badTag,
        isForgedSimulated: true,
        attackMode
      };
    }
    if (attackMode === 'replay') {
      return {
        ...legitimate,
        isForgedSimulated: true,
        attackMode
      };
    }
    // Default: forged_tag
    return {
      payload: { ...payload },
      hmacTag: 'deadbeef'.repeat(8),
      isForgedSimulated: true,
      attackMode: 'forged_tag'
    };
  }

  /**
   * Verifies HMAC-SHA256 integrity tag and nonce uniqueness.
   */
  verifyUpdate(envelope) {
    this.stats.totalReceived++;

    if (!envelope || !envelope.payload || typeof envelope.hmacTag !== 'string') {
      this.stats.rejectedMalformed++;
      const record = {
        tick: envelope?.payload?.tick ?? -1,
        msgId: envelope?.payload?.msgId ?? 'UNKNOWN',
        status: 'REJECTED',
        reason: 'MALFORMED_ENVELOPE',
        quarantined: true,
        payload: envelope?.payload || null,
        hmacTag: envelope?.hmacTag || ''
      };
      this.auditLog.push(record);
      return { valid: false, status: 'REJECTED', reason: 'MALFORMED_ENVELOPE', record };
    }

    const { payload, hmacTag } = envelope;
    const expectedHex = crypto
      .createHmac('sha256', this.secretKey)
      .update(this.canonicalSerialize(payload))
      .digest('hex');

    let tagValid = false;
    if (hmacTag.length === expectedHex.length && /^[0-9a-f]+$/i.test(hmacTag)) {
      const actualBuf = Buffer.from(hmacTag, 'hex');
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      tagValid = crypto.timingSafeEqual(actualBuf, expectedBuf);
    }

    if (!tagValid) {
      this.stats.rejectedInvalidHmac++;
      const record = {
        tick: payload.tick,
        msgId: payload.msgId,
        issuer: payload.issuer,
        action: payload.action,
        targetId: payload.targetId,
        status: 'REJECTED',
        reason: 'INVALID_HMAC_TAG',
        quarantined: true,
        hmacPrefix: hmacTag.slice(0, 12) + '...',
        expectedPrefix: expectedHex.slice(0, 12) + '...'
      };
      this.auditLog.push(record);
      return { valid: false, status: 'REJECTED', reason: 'INVALID_HMAC_TAG', record };
    }

    if (this.seenNonces.has(payload.nonce)) {
      this.stats.rejectedReplay++;
      const record = {
        tick: payload.tick,
        msgId: payload.msgId,
        issuer: payload.issuer,
        action: payload.action,
        targetId: payload.targetId,
        status: 'REJECTED',
        reason: 'REPLAYED_NONCE',
        quarantined: true,
        hmacPrefix: hmacTag.slice(0, 12) + '...'
      };
      this.auditLog.push(record);
      return { valid: false, status: 'REJECTED', reason: 'REPLAYED_NONCE', record };
    }

    this.seenNonces.add(payload.nonce);
    this.stats.accepted++;
    const key = `${payload.targetType}:${payload.targetId}`;
    this.trustedState.set(key, { ...payload, verifiedAtTick: payload.tick });

    const record = {
      tick: payload.tick,
      msgId: payload.msgId,
      issuer: payload.issuer,
      action: payload.action,
      targetId: payload.targetId,
      status: 'VERIFIED',
      reason: 'HMAC_SHA256_OK',
      quarantined: false,
      hmacPrefix: hmacTag.slice(0, 12) + '...'
    };
    this.auditLog.push(record);
    return { valid: true, status: 'VERIFIED', reason: 'HMAC_SHA256_OK', record };
  }

  getLastTrustedState(targetType, targetId) {
    return this.trustedState.get(`${targetType}:${targetId}`) || null;
  }

  getStats() {
    const forgedAttempted = this.stats.rejectedInvalidHmac + this.stats.rejectedReplay + this.stats.rejectedMalformed;
    return {
      ...this.stats,
      forgedRejected: forgedAttempted,
      integrityRate: this.stats.totalReceived > 0
        ? ((this.stats.accepted + forgedAttempted) / this.stats.totalReceived)
        : 1
    };
  }
}

module.exports = {
  EmergencyMessageAuthenticator
};
