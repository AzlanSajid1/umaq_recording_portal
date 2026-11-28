# UMAQ Recording Website

A Vercel-deployable Next.js app for a small, invited Urdu recording pilot. Speakers register with a team access code, read prompts, record up to 30 seconds, listen, retake, and submit. Audio stays private in your Google Drive; transcripts, IDs, consent version, and progress live in Google Sheets. Google Apps Script is the backend. The Next.js server forwards requests with a server-only secret, so no Google service secret is shipped to browsers.

## What works before Google setup

The studio can record practice audio, replay it, persist a single draft in IndexedDB, and download it. Registration and cloud uploads are deliberately disabled until configured. Practice takes cannot be submitted under a registered speaker; download or discard the practice take first.

## 1. Run the frontend

Install Node.js 22 or 24 LTS. Open a terminal in this project:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. A mobile phone needs the deployed HTTPS site for microphone access; an ordinary LAN HTTP address is insufficient. Accept microphone permission. Five starter Urdu prompts are included; these are feasibility prompts, not a complete training corpus.

## 2. Create the Google resources

1. Use the Google account that will own the project data. Create a blank Google Sheet named `UMAQ Recordings` and a private Google Drive folder named `UMAQ Audio`.
2. Copy each ID from its URL: `/spreadsheets/d/SHEET_ID/edit` and `/folders/DRIVE_FOLDER_ID`. Keep the folder private; grant access only to teammates who need the recordings.
3. From the Sheet, open **Extensions → Apps Script**. Replace `Code.gs` with `google-apps-script/Code.gs` from this project.
4. Open **Project Settings → Script Properties** and add:

| Property | Value |
| --- | --- |
| `SHEET_ID` | Your spreadsheet ID |
| `DRIVE_FOLDER_ID` | Your private folder ID |
| `PORTAL_SECRET` | A long random value of at least 32 characters; keep it private |
| `INVITE_CODE` | A separate code of at least 8 characters to share with invited speakers |
| `MAX_SPEAKERS` | Optional, defaults to 100 |

Generate a secret locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Do not put secrets in Git or in any variable beginning `NEXT_PUBLIC_`.

5. Enable the manifest file in Project Settings and use `google-apps-script/appsscript.json`. The backend needs Drive and Sheets permissions to create recordings and append rows. If your Google account policy blocks these permissions or anonymous web apps, this deployment path cannot work under that policy.
6. Select the `setup` function in the editor, click **Run**, and authorize access using the data-owning Google account. Setup creates three tabs and seeds five prompts. Rerunning setup preserves existing rows. Do not rename tabs or header columns.
7. Choose **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**. The endpoint is reachable publicly, but requires the private backend secret on every request. Copy the deployed `/exec` URL, not the editor URL or `/dev` URL. Never share the backend secret with speakers.
8. After changing backend code, use **Deploy → Manage deployments → Edit → New version → Deploy** to update the existing endpoint.

## 3. Connect locally or deploy to Vercel

For local use, copy `.env.example` to `.env.local` and fill in:

```text
GOOGLE_SCRIPT_URL=https://script.google.com/macros/s/REAL_DEPLOYMENT_ID/exec
PORTAL_SECRET=the-exact-same-value-as-the-script-property
```

Restart the dev server after editing environment variables.

For Vercel, upload the source to your Git repository, import it into Vercel as a **Next.js** project, and add both variables in the Vercel project's Environment Variables settings for the intended deployment environments. Use `npm run build` as the build command and leave the output directory at its framework default. Deploy, then open the generated HTTPS link. No Vercel account or Google account is connected by this source package; these account setup steps must be done by the owner. Nothing has been deployed by the build process.

## 4. Test with yourself first

1. Open the HTTPS link on your actual phone. Join with your alias, team code, and consent.
2. Save the speaker recovery JSON somewhere private. It is a bearer credential; anyone with it can use that speaker session. Restoring on another device requires pasting its JSON contents into “Returning on another device?”.
3. Record a prompt, stop, listen, and submit. Confirm the saved message appears, a matching row exists in `Recordings`, and the file actually plays from the private Drive folder.
4. Try a retake before submission. Submit another prompt, refresh the site, and check progress remains correct.
5. Test denied microphone permission, a failed upload, restoring a draft after refresh, and a retry after a lost response. Keep the same take when retrying: recording IDs prevent duplicate rows and files.
6. Repeat on Chrome for Android and Safari for iPhone if your speakers use them. These browser/device checks have not been performed against your Google deployment.
7. Review consent wording with your supervisor before recruiting. Contact for participant questions is the team member who invited them. Do not invite minors. Public dataset release requires a separate agreement.

## Managing prompts and data

- Edit `Prompts` in Sheets: `prompt_id`, `text`, `category`, `active` (`TRUE`/`FALSE`). IDs must be unique and contain only letters, digits, underscores, or hyphens (maximum 60 characters). Keep IDs and text immutable once recordings exist; deactivate and create a new ID for corrections. Click **Refresh progress** in the app to load changes.
- Each speaker submits one accepted take per prompt. Retakes happen before submission. For a replacement after submission, ask the team to remove the old row and file, then refresh progress.
- `Recordings` contains the exact authoritative prompt text, duration, original browser audio format, file ID, bytes, and time. Recordings are WebM/Opus, Ogg/Opus, or MP4/AAC depending on the browser, not WAV. Preserve originals and decode/resample later in the training pipeline. The requested bitrate is advisory; enforce the size cap on the actual file. No claim of studio quality or a fixed sample rate is made.
- For participant deletion: locate the speaker ID, delete the corresponding Drive files and Sheet rows, remove their `Speakers` row, and ask them to clear browser site data/recovery files. Deletion from these stores cannot undo previously trained model influence. The team must define its retention period before wider recruitment.
- Rotate `INVITE_CODE` to stop new registrations under an old code. Existing sessions remain valid. Delete a `Speakers` row to revoke a session. Do not rotate `PORTAL_SECRET` casually: registration retry tokens depend on it; existing issued tokens still authenticate, but old registration retries will require assistance.

## Reliability and limits

Only the latest stopped, unsubmitted take is saved locally. Audio being recorded is not crash-safe. Browser eviction, private mode, or clearing site data can remove the draft and credentials; download an important draft and the recovery file. The app warns on navigation when a draft exists. Failed uploads retain the draft, and the same ID is reused on retry. A global Apps Script lock serializes writes; an orphaned Drive file after a Sheet failure is reused on retry. Google Drive and Sheets do not offer a shared transaction. Keep the prompt list stable while collecting.

Clips are capped at 30 seconds and 2.5 MB of audio; base64 payloads are capped at 3.5 MB, below Vercel's standard 4.5 MB request limit. This does not depend on larger-body beta features. Google storage and Apps Script quotas still apply. This is a small invited pilot, not a high-volume public service. The shared invite is an enrollment control, not strong identity verification. Do not post it publicly. No automatic paid services or billing setup are included. Monitor free account storage and hosting usage; stop collection before exhausting them.

## Validation

```sh
npm test
npm run build
npm start
```

Automated tests cover upload validation and backend consent, authentication, idempotency, failure recovery, and transcript integrity using an in-memory Apps Script mock. They do not replace a real Google upload or physical-device microphone testing.

## Reference documentation

- https://nextjs.org/docs/app/getting-started/route-handlers
- https://vercel.com/docs/functions/limitations
- https://developers.google.com/apps-script/guides/web
- https://developers.google.com/apps-script/guides/services/quotas

Project structure: `app/page.js` (studio), `app/api/portal/route.js` (server bridge), `lib/drafts.js` (local recovery), `google-apps-script/Code.gs` (Google backend).

## Checks completed for this package

- Production build passed.
- 11 automated validation/backend tests passed.
- HTTP smoke checks passed: home page 200, setup status 200, unconfigured submission 503, cross-origin submission 403.
- Browser preview was unavailable in the build environment; visual, microphone, and real Google integration checks remain for deployment.
