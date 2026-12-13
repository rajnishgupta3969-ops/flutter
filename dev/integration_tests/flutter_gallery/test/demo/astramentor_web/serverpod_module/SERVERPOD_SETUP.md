# AstraMentor Serverpod Backend & Cloud Guide

This folder contains the Serverpod Dart endpoints and `.spy.yaml` models for:
1. **Phone Number OTP & Email OTP Authentication** (`auth_endpoint.dart`, `models/otp_challenge.spy.yaml`)
2. **1-Week Free Trial, ₹99/month UPI (`rajnishgupta3969-1@okaxis`), & One-Time 12-Digit PINs** (`subscription_endpoint.dart`, `models/user_subscription.spy.yaml`, `models/activation_pin.spy.yaml`)

## Local Setup Steps (Dart + Docker)
1. Run the setup helper:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\astramentor_web\serverpod_module\setup_serverpod.ps1
   ```
   *(Or manually run `serverpod create astramentor`, copy `models/*.spy.yaml` into `lib/src/models/`, copy `*.dart` into `lib/src/endpoints/`, run `dart pub add crypto`, and run `serverpod generate`.)*
2. Start PostgreSQL & Serverpod locally:
   ```powershell
   cd astramentor_serverpod\astramentor_server
   docker compose up -d
   dart bin/main.dart --apply-migrations
   ```
3. In the AstraMentor web app (**Login → Serverpod Connect**), enter your Serverpod server URL (for example `http://127.0.0.1:8082`) and click **Test & Connect Serverpod**.

## Serverpod Cloud Auth & Launch (`scloud`)
To deploy your Serverpod backend to Serverpod Cloud without managing Docker manually:

1. Run the helper script (or follow the commands below manually):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\astramentor_web\serverpod_module\cloud_launch.ps1
   ```
2. Manual commands inside `astramentor_server`:
   ```powershell
   dart pub global activate serverpod_cloud_cli
   scloud auth login        # Browser OAuth login (or set $env:SERVERPOD_CLOUD_TOKEN)
   scloud launch            # First-time setup + scloud.yaml + initial deploy
   # For later updates after edits:
   scloud deploy
   ```
3. After launch, Serverpod Cloud provisions default URLs:
   - **API URL (Flutter & Node Bridge):** `https://<your-project>.api.serverpod.space/`
   - **Web URL:** `https://<your-project>.serverpod.space/`
   - **Insights:** `https://<your-project>.insights.serverpod.space/`
4. Connect AstraMentor Web / Mobile:
   - **Web App (`server.js` / UI):** Open **Login → Serverpod Connect**, paste `https://<your-project>.api.serverpod.space`, and click **Test & Connect** (or set `$env:SERVERPOD_URL`).
   - **Flutter Mobile & Web:** Point `Client('https://<your-project>.api.serverpod.space/')` in `astramentor_flutter`.
