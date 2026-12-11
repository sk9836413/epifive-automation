# Threads setup (EpiFive) — owner steps, ek baar

Iske baad sab cloud me chalta hai: roz ka Threads post (`social.yml`), apne posts ke comments ka reply (`replies.yml`),
token ka weekly refresh aur web-dev lead list (`threads.yml`). PC pe kuch nahi chalta.

Kisi bhi step me token ya secret chat me paste mat karna: sirf clipboard → file.

## 1. Meta app "Epifive" me Threads settings (browser)

developers.facebook.com/apps → **Epifive** → **Use cases** → **Access the Threads API** → **Customize**:

- **Permissions**: ye sab "Added" hone chahiye: `threads_basic`, `threads_content_publish`, `threads_read_replies`,
  `threads_manage_replies`, `threads_keyword_search`.
- **Settings** → **Redirect Callback URLs** me ye add karo aur Save: `https://localhost/threads-callback`
  (Uninstall aur Delete callback me bhi yahi daal sakte ho.)
- Isi page pe **Threads app ID** aur **Threads app secret** dikhenge (step 3 me chahiye).

## 2. EpiFive ka Threads account ko tester banao (app abhi Development mode me hai)

App → **App roles** → **Roles** → **Add People** → **Threads Tester** → EpiFive ka Threads username.
Phir Threads app me (EpiFive account se): **Settings → Account → Website permissions → Invites** → **Accept**.

## 3. App ID aur secret file me save karo (PowerShell)

Threads app ID copy karo, phir:

```powershell
New-Item -ItemType Directory -Force "$HOME\.epifive" | Out-Null; "THREADS_APP_ID=$(Get-Clipboard)" | Set-Content "$HOME\.epifive\threads-app.env"
```

Ab Threads app secret copy karo ("Show" dabake), phir:

```powershell
"THREADS_APP_SECRET=$(Get-Clipboard)" | Add-Content "$HOME\.epifive\threads-app.env"
```

## 4. Login karke 60 din ka token banao

```powershell
cd E:\epifive-automation; git pull; node tools\threads-login.mjs
```

Browser me Threads login khulega → EpiFive account se login → **Allow**. Phir ek page "can't be reached" dikhega
(ye normal hai). Uska poora address copy karo (address bar pe click, Ctrl+A, Ctrl+C), terminal me aake Enter dabao.
Script `"status": "ok"` aur Threads username dikhayega aur token `$HOME\.epifive\threads.env` me likh dega.

## 5. Secret aur switch set karo

```powershell
gh secret set -f "$HOME\.epifive\threads.env" -R sk9836413/epifive-automation
```

```powershell
gh variable set THREADS --body on -R sk9836413/epifive-automation
```

## 6. Test: ek post abhi

```powershell
gh workflow run threads.yml -R sk9836413/epifive-automation -f task=smoke
```

Isse latest shared article ka ek text post Threads pe jayega. Uske baad roz ka share apne aap Threads pe bhi jayega.

## 7. Lead list ke liye (baad me, Meta approval)

Threads keyword search (`threads_keyword_search`) bina **App Review (Advanced Access)** ke sirf EpiFive ke apne posts
dhundhta hai, isliye tab tak lead list khali rahegi (`threads.yml` roz bata deta hai). Approval ke liye:
App → **App Review → Permissions and features** → `threads_keyword_search` (aur `threads_basic`,
`threads_content_publish`, `threads_read_replies`, `threads_manage_replies`) ke liye **Request advanced access**.
Meta mangta hai: app **Live** mode me, Privacy Policy URL (`https://www.epifive.com/privacy`), data deletion
instructions URL, app icon, aur ek short screen recording jisme dikhe ki app kya karta hai (search → drafts list →
aap khud reply karte ho). Business verification bhi maang sakta hai.

## Token khatam ho jaye to

`threads.yml` token ko har hafte refresh karta hai. Agar kabhi refresh fail ho aur 14 din se kam bache, run fail hoke
batayega: tab sirf step 4 aur 5 dobara karo.
