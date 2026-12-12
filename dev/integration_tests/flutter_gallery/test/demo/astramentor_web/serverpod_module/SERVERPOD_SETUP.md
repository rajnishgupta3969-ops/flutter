# AstraMentor Serverpod Backend Integration Guide

This folder contains the Serverpod Dart endpoints and `.spy.yaml` models for:
1. **Phone Number OTP & Email OTP Authentication** (`auth_endpoint.dart`, `models/otp_challenge.spy.yaml`)
2. **1-Week Free Trial & ₹99/month UPI Subscription** (`subscription_endpoint.dart`, `models/user_subscription.spy.yaml`) configured to receive payments at **`rajnishgupta3969-1@okaxis`**.

## Setup Steps (When Serverpod CLI + PostgreSQL/Docker are installed)
1. Create a Serverpod project:
   ```bash
   serverpod create astramentor
   ```
2. Copy `models/*.spy.yaml` into `astramentor_server/lib/src/models/` and run:
   ```bash
   cd astramentor_server
   serverpod generate
   ```
3. Copy `auth_endpoint.dart` and `subscription_endpoint.dart` into `astramentor_server/lib/src/endpoints/`.
4. Start PostgreSQL & Serverpod:
   ```bash
   docker compose up -d
   dart bin/main.dart --apply-migrations
   ```
5. In the AstraMentor web app (`Login / Serverpod` modal), enter your Serverpod server URL (e.g. `http://127.0.0.1:8082`) and click **Test & Connect Serverpod**.
