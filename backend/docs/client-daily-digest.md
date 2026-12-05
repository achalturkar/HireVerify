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

## Schedule the job on a VPS

The job is a one-shot command and is not started by the API server. Configure the VPS scheduler to
run it every minute so client-specific timezones and daylight-saving transitions are respected.
For a Linux VPS using cron, edit the crontab with `crontab -e` and add:

```cron
* * * * * cd /srv/hireverify/backend && npm run job:client-daily-digest >> /var/log/hireverify-client-daily-digest.log 2>&1
```

Replace `/srv/hireverify/backend` with the deployed backend path. Use the full path to `npm` if
cron does not include it in `PATH`. The backend `.env` must contain valid SMTP settings.

To run the job manually for a one-time check, run this from the backend directory:

```sh
npm run job:client-daily-digest
```
