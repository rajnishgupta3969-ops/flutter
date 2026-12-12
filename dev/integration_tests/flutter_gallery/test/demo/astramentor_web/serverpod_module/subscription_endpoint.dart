import 'package:serverpod/serverpod.dart';

import '../generated/protocol.dart';

/// Serverpod Subscription Endpoint for 7-Day Free Trial & ₹99/mo UPI Payments.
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
      existing.planId = 'trial';
      existing.status = 'trial';
      existing.trialStartedAt = now;
      existing.trialEndsAt = now.add(const Duration(days: 7));
      return UserSubscription.db.updateRow(session, existing);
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

  /// Generates a standard NPCI UPI intent link for ₹99/mo or ₹249/mo plans.
  Future<Map<String, dynamic>> createUpiIntent(
    Session session, {
    required int amountInr,
    required String planId,
  }) async {
    final uri = Uri(
      scheme: 'upi',
      host: 'pay',
      queryParameters: {
        'pa': defaultReceiverUpi,
        'pn': 'Rajnish Gupta',
        'cu': 'INR',
        'am': amountInr.toStringAsFixed(2),
        'tn': 'AstraMentor $planId Subscription',
      },
    ).toString();

    return {
      'ok': true,
      'receiverUpiId': defaultReceiverUpi,
      'amountInr': amountInr,
      'upiUri': uri,
    };
  }

  /// Activates the ₹99 or ₹249 subscription after recording the UPI UTR reference.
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
    if (sub == null) {
      sub = await startFreeTrial(session, userId: userId);
    }
    sub.planId = planId;
    sub.status = 'active';
    sub.nextBillingAt = now.add(const Duration(days: 30));
    sub.lastUtr = utr.trim();
    sub.amountPaidInr = amountPaidInr;
    return UserSubscription.db.updateRow(session, sub);
  }
}
