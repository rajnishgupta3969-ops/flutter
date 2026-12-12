import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:serverpod/serverpod.dart';

import '../generated/protocol.dart';

/// AstraMentor Serverpod Auth Endpoint supporting Phone Number & Email OTP.
class AstraAuthEndpoint extends Endpoint {
  static const int _otpExpiryMinutes = 5;

  /// Sends a 6-digit OTP to either a phone number or an email address.
  Future<Map<String, dynamic>> requestOtp(
    Session session, {
    required String channel,
    required String identifier,
  }) async {
    final cleanChannel = channel == 'email' ? 'email' : 'phone';
    final normalized = _normalizeIdentifier(cleanChannel, identifier);
    if (normalized.isEmpty) {
      throw Exception('Invalid $cleanChannel identifier');
    }

    final otp = (100000 + Random.secure().nextInt(900000)).toString();
    final hash = sha256.convert(utf8.encode('$normalized:$otp')).toString();
    final expiresAt =
        DateTime.now().toUtc().add(const Duration(minutes: _otpExpiryMinutes));

    final existing = await OtpChallenge.db.findFirstRow(
      session,
      where: (t) =>
          t.channel.equals(cleanChannel) & t.identifier.equals(normalized),
    );

    if (existing != null) {
      existing.otpHash = hash;
      existing.expiresAt = expiresAt;
      existing.attempts = 0;
      await OtpChallenge.db.updateRow(session, existing);
    } else {
      await OtpChallenge.db.insertRow(
        session,
        OtpChallenge(
          channel: cleanChannel,
          identifier: normalized,
          otpHash: hash,
          expiresAt: expiresAt,
          attempts: 0,
        ),
      );
    }

    // Hook your SMS provider (Twilio / MSG91) or SMTP mailer here.
    session.log('[OTP:$cleanChannel] $normalized -> $otp');

    return {
      'ok': true,
      'channel': cleanChannel,
      'identifier': normalized,
      'expiresInSec': _otpExpiryMinutes * 60,
    };
  }

  /// Verifies the 6-digit OTP and ensures a 1-week free trial subscription exists.
  Future<Map<String, dynamic>> verifyOtp(
    Session session, {
    required String channel,
    required String identifier,
    required String otp,
    required int userId,
  }) async {
    final cleanChannel = channel == 'email' ? 'email' : 'phone';
    final normalized = _normalizeIdentifier(cleanChannel, identifier);
    final challenge = await OtpChallenge.db.findFirstRow(
      session,
      where: (t) =>
          t.channel.equals(cleanChannel) & t.identifier.equals(normalized),
    );

    if (challenge == null ||
        DateTime.now().toUtc().isAfter(challenge.expiresAt)) {
      throw Exception('OTP expired or not found');
    }

    final candidateHash =
        sha256.convert(utf8.encode('$normalized:${otp.trim()}')).toString();
    if (candidateHash != challenge.otpHash) {
      challenge.attempts += 1;
      await OtpChallenge.db.updateRow(session, challenge);
      throw Exception('Incorrect OTP');
    }

    await OtpChallenge.db.deleteRow(session, challenge);

    var sub = await UserSubscription.db.findFirstRow(
      session,
      where: (t) => t.userId.equals(userId),
    );

    if (sub == null) {
      final now = DateTime.now().toUtc();
      sub = await UserSubscription.db.insertRow(
        session,
        UserSubscription(
          userId: userId,
          phone: cleanChannel == 'phone' ? normalized : null,
          email: cleanChannel == 'email' ? normalized : null,
          planId: 'trial',
          status: 'trial',
          trialStartedAt: now,
          trialEndsAt: now.add(const Duration(days: 7)),
          receiverUpiId: 'rajnishgupta3969-1@okaxis',
          amountPaidInr: 0,
        ),
      );
    }

    return {'ok': true, 'subscription': sub.toJson()};
  }

  String _normalizeIdentifier(String channel, String raw) {
    final s = raw.trim();
    if (channel == 'email') return s.toLowerCase();
    final digits = s.replaceAll(RegExp(r'[^\d+]'), '');
    if (RegExp(r'^\d{10}$').hasMatch(digits)) return '+91$digits';
    if (RegExp(r'^\+\d{10,15}$').hasMatch(digits)) return digits;
    return '';
  }
}
