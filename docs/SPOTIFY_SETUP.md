# Spotify setup

Studyverse plays study music from **your** Spotify account. Setup takes about 3 minutes and happens once.

1. Go to https://developer.spotify.com/dashboard, sign in, and click **Create app**.
2. Name it anything, for example "My Studyverse". Tick **Web API** and **Web Playback SDK**.
3. Add these Redirect URIs (they must match exactly):
   - `http://127.0.0.1:43821/callback` (desktop app)
   - `http://127.0.0.1:5173/callback` (browser / `npm run dev`)
   - `com.studyverse.app://callback` (Android phone app)
   - `https://<your computer's Wi-Fi address>:5443/callback` (phone browser through `npm run phone`; the command prints the exact address)
4. Save, then copy the **Client ID**. You do not need the client secret; never paste it anywhere.
5. In Studyverse open **Music** (or **Settings → Audio & music**), paste the Client ID and click **Connect Spotify**.

While the app is in Spotify's "Development mode", add your Spotify account's email under **User Management** in the dashboard.

## How it behaves

- **Study sessions:** choose a playlist with **Set for study**. When a study timer starts, it plays automatically. It never interrupts music that is already playing, it can pause during breaks, and it pauses when the session ends if Studyverse started it.
- **Built-in player:** needs Spotify Premium and a browser engine that supports protected audio. If it cannot start, Studyverse controls another device instead, such as the Spotify app on your PC or phone, through **Devices → Play here**.
- **Phone (Android):** sign-in opens Spotify's page in your browser and returns to the app. Android's web view cannot play Spotify's protected audio, so the music plays in the Spotify app on the phone: open Spotify once, then pick it under **Devices → Play here**. Rigby's Review controls it from there (Premium needed for control).
- **Phone browser:** run `npm run phone` on your computer and open the https link it prints on your phone (same Wi-Fi). Phones need https for the sign-in, and the certificate is made on your computer, so the browser warns once: tap **Advanced**, then **Proceed**. Sign-in happens in the same tab and comes back to the app. Phone browsers can't run Spotify's built-in player, so music plays in the Spotify app: open it, then pick it under **Devices → Play here**. On a plain `http://` address, Connect is disabled and the app says why.
- **Free accounts:** you can see what is playing, but Spotify only allows playback control on Premium.
- **Offline or not set up:** the rest of Studyverse works normally, and the **Local files** tab plays your own music.

## Security

- The sign-in uses Authorization Code with PKCE. There is no client secret in the app.
- The desktop app receives the redirect on a one-time local listener on 127.0.0.1 and closes it immediately afterwards.
- Tokens are stored in the Windows Credential Manager (desktop), or the app's private local storage (web and phone), never in the database or in backups.
- **Disconnect** removes them.
