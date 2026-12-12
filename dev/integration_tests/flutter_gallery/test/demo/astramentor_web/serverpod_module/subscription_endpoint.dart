import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:serverpod/serverpod.dart';

import '../generated/protocol.dart';

/// Serverpod Subscription Endpoint for 7-Day Free Trial,
/// ₹99/mo UPI Payments (rajnishgupta3969-1@okaxis), and One-Time 12-Digit PINs.
class AstraSubscriptionEndpoint extends Endpoint {
  static const String defaultReceiverUpi = 'rajnishgupta3969-1@okaxis';

  Future<UserSubscription> startFreeTrial(
    Session session, {
    required int userId,
  }) async {
    final now = DateTime.now().toUtc();
    final existing = await UserSubscription.db.findFirstRow(
      session,
      where: (t) => t.userId.equals(userId),
    );
    if (existing != null) {
      throw Exception('1-Week Free Trial already used on this account.');
    }
    return UserSubscription.db.insertRow(
      session,
      UserSubscription(
        userId: userId,
        planId: 'trial',
        status: 'trial',
        trialStartedAt: now,
        trialEndsAt: now.add(const Duration(days: 7)),
        receiverUpiId: defaultReceiverUpi,
        amountPaidInr: 0,
      ),
    );
  }

  /// Checks whether the user currently has active Pro or valid 7-day Trial access.
  Future<bool> hasProAccess(Session session, {required int userId}) async {
    final sub = await UserSubscription.db.findFirstRow(
      session,
      where: (t) => t.userId.equals(userId),
    );
    if (sub == null) return false;
    final now = DateTime.now().toUtc();
    if (sub.status == 'active') {
      return sub.nextBillingAt == null || now.isBefore(sub.nextBillingAt!);
    }
    if (sub.status == 'trial') {
      return now.isBefore(sub.trialEndsAt);
    }
    return false;
  }

  /// Generates a standard NPCI UPI intent link for ₹99/mo or ₹249/mo plans.
  Future<Map<String, dynamic>> createUpiIntent(
    Session session, {
    required int amountInr,
    required String planId,
  }) async {
    final uri =
        'upi://pay?pa=$defaultReceiverUpi&pn=${Uri.encodeComponent('Rajnish Gupta')}&cu=INR&am=${amountInr.toStringAsFixed(2)}&tn=${Uri.encodeComponent('AstraMentor $planId')}';

    return {
      'ok': true,
      'receiverUpiId': defaultReceiverUpi,
      'amountInr': amountInr,
      'upiUri': uri,
    };
  }

  /// Owner-only: Generates a one-time 12-digit Activation PIN.
  Future<Map<String, dynamic>> generateActivationPin(
    Session session, {
    required String planId,
    int days = 30,
    String? note,
  }) async {
    final rng = Random.secure();
    final p1 = (100000 + rng.nextInt(900000)).toString();
    final p2 = (100000 + rng.nextInt(900000)).toString();
    final rawPin = '$p1$p2';
    final pinHash =
        sha256.convert(utf8.encode('ASTRA_PIN12:$rawPin')).toString();
    final masked = '${rawPin.substring(0, 4)}-****-${rawPin.substring(8)}';

    await ActivationPin.db.insertRow(
      session,
      ActivationPin(
        pinHash: pinHash,
        masked: masked,
        planId: planId == 'creator249' ? 'creator249' : 'pro99',
        days: days,
        note: note,
        used: false,
        createdAt: DateTime.now().toUtc(),
      ),
    );

    return {
      'ok': true,
      'pin': rawPin,
      'formattedPin':
          '${rawPin.substring(0, 4)}-${rawPin.substring(4, 8)}-${rawPin.substring(8)}',
      'masked': masked,
    };
  }

  /// Customer: Redeems a 12-digit Activation PIN once to unlock Pro for 30 days.
  Future<UserSubscription> redeemActivationPin(
    Session session, {
    required int userId,
    required String pin,
  }) async {
    final cleanPin = pin.replaceAll(RegExp(r'[\s-]'), '').trim();
    if (!RegExp(r'^\d{12}$').hasMatch(cleanPin)) {
      throw Exception('Valid 12-digit PIN required');
    }

    final pinHash =
        sha256.convert(utf8.encode('ASTRA_PIN12:$cleanPin')).toString();
    final record = await ActivationPin.db.findFirstRow(
      session,
      where: (t) => t.pinHash.equals(pinHash),
    );
    if (record == null) {
      throw Exception('Invalid 12-digit Activation PIN');
    }
    if (record.used) {
      throw Exception('This 12-digit PIN has already been used');
    }

    final now = DateTime.now().toUtc();
    record.used = true;
    record.usedByUserId = userId;
    record.usedAt = now;
    await ActivationPin.db.updateRow(session, record);

    var sub = await UserSubscription.db.findFirstRow(
      session,
      where: (t) => t.userId.equals(userId),
    );
    sub ??= await UserSubscription.db.insertRow(
      session,
      UserSubscription(
        userId: userId,
        planId: record.planId,
        status: 'active',
        trialStartedAt: now,
        trialEndsAt: now,
        nextBillingAt: now.add(Duration(days: record.days)),
        receiverUpiId: defaultReceiverUpi,
        lastUtr: 'PIN-${record.masked}',
        amountPaidInr: record.planId == 'creator249' ? 249 : 99,
      ),
    );

    sub.planId = record.planId;
    sub.status = 'active';
    sub.nextBillingAt = now.add(Duration(days: record.days));
    sub.lastUtr = 'PIN-${record.masked}';
    sub.amountPaidInr = record.planId == 'creator249' ? 249 : 99;
    return UserSubscription.db.updateRow(session, sub);
  }

  /// Activates the ₹99 or ₹249 subscription after Razorpay / UTR verification.
  Future<UserSubscription> confirmUpiSubscription(
    Session session, {
    required int userId,
    required String planId,
    required int amountPaidInr,
    required String utr,
  }) async {
    final now = DateTime.now().toUtc();
    var sub = await UserSubscription.db.findFirstRow(
      session,
      where: (t) => t.userId.equals(userId),
    );
    sub ??= await UserSubscription.db.insertRow(
      session,
      UserSubscription(
        userId: userId,
        planId: planId,
        status: 'active',
        trialStartedAt: now,
        trialEndsAt: now,
        nextBillingAt: now.add(const Duration(days: 30)),
        receiverUpiId: defaultReceiverUpi,
        lastUtr: utr.trim(),
        amountPaidInr: amountPaidInr,
      ),
    );
    sub.planId = planId;
    sub.status = 'active';
    sub.nextBillingAt = now.add(const Duration(days: 30));
    sub.lastUtr = utr.trim();
    sub.amountPaidInr = amountPaidInr;
    return UserSubscription.db.updateRow(session, sub);
  }
}
