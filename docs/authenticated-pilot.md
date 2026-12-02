# Watchpost authenticated pilot rehearsal

Use a separate Railway environment and a private PostgreSQL database with sample data. Keep the public sample preview in demo mode. For an empty pilot database, establish the legacy schema before running the numbered migrations. Follow the rehearsal process in [Database migrations](database-migrations.md).

## Firebase access

Configure Google sign-in and authorize the pilot application's hostname in the Firebase project used by `firebase-applet-config.json`. If using a separate Firebase project, update the public web configuration in the pilot build so the browser and server use the same project. Configure the project's Firestore database and review its rules before inviting pilot accounts.

Give the backend Firebase Authentication user lookup access for the same project. Use Application Default Credentials where available. If Railway needs a service account key, set `FIREBASE_ADMIN_CREDENTIALS_JSON` as a sealed runtime variable containing the service account JSON. Keep the key out of Git, client variables, build artifacts and logs. Restrict the service account to the permissions the application needs. A credential for another project is rejected at startup.

Leave `VITE_DEMO_MODE` disabled in the pilot build. A valid Firebase token with unavailable PostgreSQL returns HTTP 503 from authenticated API routes. Invalid or expired tokens return HTTP 401.

## End-to-end acceptance

1. Sign in as a pilot administrator, create a sample company and assign a sample site to it.
2. Have separate Guard and Supervisor users sign in and verify their email addresses. Assign them to the sample site.
3. Turn off Wi-Fi on the work phone. Sign in as the assigned Guard and record a sample checkpoint using a provisioned credential.
4. Verify the record is visible to the assigned Supervisor, survives an application restart and is inaccessible to a user assigned only to a different site.
5. Repeat with an incident entered offline. Reconnect as the same Guard and confirm it syncs once at the selected site.
6. Record the tested commit, device, connection, roles and outcome. Record NFC hardware and APK testing separately.
