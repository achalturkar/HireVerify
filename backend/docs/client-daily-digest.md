# Client daily BGV digest

The client daily digest is opt-in. A company admin or superadmin can enable it from a client's
**Daily email updates** tab. It sends recent case activity from the previous 24 hours to the
client's primary contact email at its configured local time. No email is sent when there are no
qualifying updates. Each client can use its own daily send time and IANA timezone; existing clients
default to 9:00 AM Asia/Kolkata.

The digest contains candidate and case names, the event message, current case status, and update
time. It does not include verification documents or detailed findings.

## Deploy the database change

Apply the Prisma migration and regenerate the Prisma client during deployment:

```powershell
npm run db:deploy
npm run build
```

Run these commands from the `backend` directory.

## Automatic scheduling

The API starts a digest scheduler automatically. It checks immediately on startup and then every
minute, using each client's timezone to determine whether its configured send time has arrived.
Keep at least one backend API process running and configure valid SMTP settings in its `.env`.
Do not also run the one-shot job from an external cron scheduler; running both can cause duplicate
emails if they execute at the same time.

To run the job manually for a one-time check, run this from the backend directory:

```sh
npm run job:client-daily-digest
```
