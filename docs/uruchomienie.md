# Pingu: jak wszystko uruchomić

Kolejność: najpierw **część informatyczna** (Supabase, aplikacja w przeglądarce, Android), potem **część IoT** (radar, ESP32, kalibracja, testy na żywo). Każdy krok kończy się sprawdzeniem „✅ Działa, gdy…”. Nie idź dalej, dopóki ono nie przejdzie.

Wszystkie polecenia są dla **PowerShella na Windowsie**, uruchamianego w folderze repo (np. `C:\dev\pingu`). Na co dzień wystarczą skróty npm z [README](../README.md#skróty-z-głównego-folderu-repo): `npm run web`, `npm run release`, `npm run functions`.

---

## Część A: informatyczna

### A0. Programy

| Program | Po co | Uwagi |
|---|---|---|
| Git | repo | git-scm.com |
| Node.js 22 LTS | aplikacja, Supabase CLI | nodejs.org; sprawdź `node -v` |
| VS Code | edycja | masz |
| Android Studio | budowanie APK | najnowsza wersja (ma wbudowane JDK 21, którego wymaga Capacitor 7) |
| Arduino IDE 2 | firmware | dopiero w części B |

Supabase CLI nie trzeba instalować osobno, używamy `npx supabase …`.

### A1. Repo i sekrety

```powershell
git clone https://github.com/Vetrox2/pingu
cd pingu
powershell -ExecutionPolicy Bypass -File tools\gen-secrets.ps1
```

Skrypt wypisze trzy linie: `ACCESS_CODE`, `RADAR_CODE`, `CRON_SECRET`. Zapisz je od razu w pliku, którego git nie śledzi:

```powershell
powershell -ExecutionPolicy Bypass -File tools\gen-secrets.ps1 | Out-File -Encoding ascii supabase\.env
git check-ignore -v supabase\.env     # musi coś wypisać = plik jest ignorowany
```

`ACCESS_CODE` to Twój Kod dostępu do aplikacji; warto go mieć też w menedżerze haseł. Zgubione sekrety nie są problemem: wygenerujesz nowe, ustawisz je w Supabase (A5) i wgrasz `RADAR_CODE` do ESP.

### A2. Projekt Supabase

1. supabase.com → **New project**, region **Central EU (Frankfurt)**, zapisz hasło bazy. W sekcji **Data access**:
   - **Enable Data API**: ✅ zostaw włączone (Edge Functions czytają bazę przez Data API),
   - **Grant API access to new tables automatically**: ⬜ wyłączone (migracja sama nadaje uprawnienia tylko `service_role`, więc klucz publishable nie widzi tabel w ogóle),
   - **Enable RLS on new tables automatically**: ✅ włącz (dodatkowe zabezpieczenie; migracja i tak włącza RLS).
2. Z panelu skopiuj (Project Settings → **API Keys** / **Data API**):
   - **Project URL**: `https://<ref>.supabase.co` (`<ref>` to identyfikator projektu),
   - klucz **publishable**: `sb_publishable_…`.

   Klucz `secret` / `service_role` **nigdzie nie wpisuj**. Edge Functions dostają go same.

### A3. Test kanału Realtime (5 minut, ważne)

To sprawdza założenie, na którym stoi Podgląd na żywo. Instrukcja jest w [tools/spike-broadcast/README.md](../tools/spike-broadcast/README.md): `listen.html` w przeglądarce + `send.ps1`.

✅ **Działa, gdy** w `listen.html` pojawiają się linie `frame: {...}` z opóźnieniem rzędu 100-300 ms.
❌ Jeśli `send.ps1` dostaje **401/403**, zatrzymaj się i daj mi znać: trzeba zmienić sposób nadawania (plan B w ADR 0002).

### A4. Baza: tabele i harmonogram

```powershell
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push --remote
```

`db push` uruchamia migrację z `supabase/migrations/`: tworzy tabele, włącza RLS, funkcje mapy cieplnej i sprzątanie po 60 dniach.

✅ **Działa, gdy** w panelu **Table Editor** widzisz tabele `plans`, `recordings`, `motion_batches`, `settings` itd., a każda ma plakietkę **RLS enabled**.

Nowsze CLI bez `--remote` próbuje lokalnej bazy w Dockerze (błąd `127.0.0.1:54322`). Jeśli `db push` zgłosi błąd rozszerzenia `pg_cron` albo `pg_net`: Database → **Extensions**, włącz oba i powtórz `db push`.

### A5. Sekrety i Edge Functions

```powershell
npx supabase secrets set --env-file supabase\.env --project-ref <ref>
npx supabase functions deploy --project-ref <ref>
```

`functions deploy` wdraża trzy funkcje: `device`, `app`, `cron-check`. `supabase/config.toml` wyłącza w nich weryfikację JWT, bo same sprawdzają kody.

Sprawdzenie z PowerShella (podmień `<ref>` i kody):

```powershell
$base = "https://<ref>.supabase.co/functions/v1"
Invoke-RestMethod "$base/app/session" -Headers @{ "x-access-code" = "<ACCESS_CODE>" }
Invoke-RestMethod "$base/device/heartbeat" -Method Post -ContentType "application/json" `
  -Headers @{ "x-radar-code" = "<RADAR_CODE>" } -Body '{"fw":"test","rssi":-50,"uptime":1}'
Invoke-RestMethod "$base/app/session" -Headers @{ "x-access-code" = "zly" }   # ma być błąd 401
```

✅ **Działa, gdy** pierwsze polecenie zwraca `ok: True`, drugie `live: null`, a trzecie kończy się błędem 401. Po drugim poleceniu `session` pokazuje `radar.online = True`.

### A6. Powiadomienie „Radar padł” (pg_cron)

Otwórz `supabase/sql/cron-check.sql`, podmień dwie wartości (URL projektu i `CRON_SECRET`), wklej całość do **SQL Editor** i uruchom. Potem cofnij zmiany w pliku (`git checkout supabase/sql/cron-check.sql`), żeby sekret nie trafił do repo.

✅ **Działa, gdy** w Integrations → **Cron** widzisz zadania `pingu-retention` i `pingu-radar-offline-check`, a historia uruchomień drugiego pokazuje sukces co 5 min.

### A7. Firebase (push na telefon)

1. console.firebase.google.com → **Add project** (Analytics niepotrzebne).
2. **Add app → Android**, package name dokładnie: `io.github.vetrox2.pingu`. Pobierz **google-services.json** i odłóż go na później (krok A10).
3. Project settings → **Service accounts** → **Generate new private key**. Pobierze się plik JSON.
4. Supabase → Edge Functions → **Secrets** → dodaj sekret `FCM_SERVICE_ACCOUNT` i wklej **całą zawartość** tego pliku JSON jako wartość.

Plików z Firebase nie wrzucaj do repo. `.gitignore` już blokuje `google-services.json`.

### A8. Aplikacja lokalnie (przeglądarka)

```powershell
cd app
copy .env.example .env.local    # wpisz URL i klucz publishable
npm install
npm run dev
```

Otwórz http://localhost:5173 i wpisz `ACCESS_CODE`.

✅ **Działa, gdy** po zalogowaniu widzisz zakładki, a chip w prawym górnym rogu mówi **Radar online** (dzięki heartbeatowi z A5; po 10 min zrobi się offline, to normalne).

Na start utwórz plan: **Plany → +**, nazwij go, rozmiary pokoju wpisz w panelu X/Y/Szer./Dł., dodaj meble, **zapisz** (ikona dyskietki) i oznacz plan **gwiazdką** jako aktywny.

### A9. GitHub Pages

Strona jest budowana na Twoim komputerze i wypychana na gałąź `gh-pages` (bez GitHub Actions).

1. Repo na GitHubie → Settings → **Pages** → Source: **Deploy from a branch**, gałąź **gh-pages**, folder **/ (root)**. Gałąź pojawi się po pierwszym wdrożeniu (punkt 2), więc wróć tu po nim.
2. W folderze `app` (wartości bierze z `app\.env.local`):
   ```powershell
   npm run deploy:pages
   ```
3. Każda zmiana w aplikacji: znowu `npm run deploy:pages`.

✅ **Działa, gdy** po 1-2 min https://vetrox2.github.io/pingu/ pokazuje ekran Kodu dostępu, a odświeżenie strony na `/pingu/plans` nie daje 404.

(Alternatywa, gdy GitHub Actions działa na koncie: Source „GitHub Actions”, zmienne repo `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY`, ręczne uruchomienie workflow **app-pages**.)

### A10. Android (APK)

1. Skopiuj `google-services.json` (z A7) do `app\android\app\`. Folder `android` powstanie przy pierwszym uruchomieniu skryptu; jeśli go jeszcze nie ma, uruchom skrypt raz, skopiuj plik i uruchom ponownie.
2. Z głównego folderu repo:
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\build-apk.ps1
   ```
   Skrypt sam znajdzie JDK i SDK z Android Studio, zbuduje aplikację i zostawi plik `app\apk\pingu-<wersja>.apk`. Z `-Release` od razu wrzuci go jako GitHub Release (wymaga `gh`), inaczej wrzuć plik ręcznie: GitHub → **Releases** → **Draft a new release**.
3. Na telefonie otwórz Release w przeglądarce, pobierz APK i zainstaluj (Android zapyta o zgodę na instalację z przeglądarki).
4. W aplikacji: Ustawienia → Powiadomienia → **Włącz**.

✅ **Działa, gdy** w Supabase w tabeli `push_tokens` pojawia się wiersz.

**Aktualizacje:** `npm run update` wydaje nową wersję interfejsu jako Release (`pingu-web-X.Y.Z.zip`); aplikacja na telefonie sprawdza Releases przy starcie i po powrocie, pobiera paczkę w tle i włącza ją przy następnym otwarciu (albo od razu przyciskiem „Teraz”). Nowe APK (`npm run release`) jest potrzebne tylko przy zmianach natywnych: nowe wtyczki, uprawnienia, ikona.

**Ważne:** bez `google-services.json` w `android\app` nie włączaj powiadomień, bo aplikacja się wywali. Nowe APK instalujesz na stare (dane zostają). APK w publicznym Release może pobrać każdy, ale bez Kodu dostępu nic nie zobaczy.

---

## Część B: IoT

### B1. Podłączenie

| Radar LD2450 | ESP32-C6 |
|---|---|
| 5V | 5V / VBUS (nie 3V3!) |
| GND | GND |
| TX | GPIO 4 |
| RX | GPIO 5 |

Najpierw sprawdź na opisie swojej płytki, czy GPIO 4 i 5 są wyprowadzone. Jeśli nie, zmień `RADAR_RX_PIN` / `RADAR_TX_PIN` w `firmware/pingu/config.h`. Zasilanie: ładowarka USB 5 V, minimum 1 A.

**Ustawienie radaru (płytka HLHN):** pionowo, na krótszym boku, **kabel z pinami wychodzi do góry**, strona z antenami (złote kwadraciki) patrzy na pokój. Wtedy lewo i prawo w widoku surowym zgadzają się z rzeczywistością. Położony dłuższym bokiem do podłoża radar nie widzi ruchu w bok (mierzy wtedy kąt góra–dół). Sprawdzenie w trybie `t`: krok 70 cm w bok zmienia x o około 700 mm.

### B2. Arduino IDE

Ustawienie płytki (paczka esp32 3.x, **ESP32C6 Dev Module**, **USB CDC On Boot: Enabled**) jest opisane w [firmware/README.md](../firmware/README.md). Nie trzeba instalować żadnych dodatkowych bibliotek.

### B3. Sekrety firmware'u

Skopiuj `firmware/pingu/secrets.example.h` jako `firmware/pingu/secrets.h` i uzupełnij:
- `WIFI_NETWORKS`: domowe Wi-Fi i hotspot telefonu. ESP32-C6 łączy się tylko w **2,4 GHz**, więc na hotspocie włącz pasmo 2,4 GHz.
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`: te same wartości co w aplikacji.
- `RADAR_CODE`: ten sam co w sekretach Supabase.

`secrets.h` jest w `.gitignore`.

### B4. Wgranie i sprawdzenie w Serial Monitorze (115200)

Otwórz `firmware/pingu/pingu.ino`, kliknij **Upload** (jeśli nie startuje: przytrzymaj BOOT, wciśnij RESET, puść BOOT). Potem wysyłaj litery:

| Litera | Czego oczekiwać |
|---|---|
| `f` | około 10 ramek/s, odstęp około 100 ms, `błędne: 0`. **Zapisz zmierzony odstęp.** |
| `t` | przy ruchu przed radarem: `x=… y=… mm`, y rośnie, gdy się oddalasz |
| `i` | `Wi-Fi: OK`, `zegar: NTP OK` |
| `n` | `Sygnał życia -> HTTP 200`; gdy się ruszasz, co 2,5 s `paczka … -> HTTP 200` |

✅ **Działa, gdy** wszystkie cztery tryby dają powyższe wyniki. W razie problemów patrz tabela na końcu.

### B5. Pierwszy podgląd na żywo

Otwórz aplikację, zakładka **Na żywo**, i przejdź się przed radarem.

✅ **Działa, gdy** po 1-3 s pojawia się kropka. Bez Kalibracji jest to widok surowy: radar na dole, patrzy w górę. Na dole ekranu zobaczysz opóźnienie (cel: poniżej 0,5 s), a w Serial Monitorze (`n`) linie `Sygnał życia …, Sesja podglądu aktywna`.

### B6. Kalibracja

1. Postaw radar na stałe, najlepiej w rogu, skierowany po przekątnej pokoju.
2. Plany → Twój plan → **Kalibruj**.
3. **Krok 1:** stuknij miejsce radaru na planie i ustaw kierunek, w którym patrzy.
4. **Krok 2:** stań w 2-3 miejscach daleko od siebie (np. dwa przeciwległe narożniki i środek). W każdym: stuknij na planie, gdzie stoisz, naciśnij **Zbieraj 3 s** i przez ten czas kołysz się lub dreptaj w miejscu.
5. **Krok 3:** sprawdź błąd (cel: poniżej 15 cm, „dobra”), przejdź się po pokoju i porównaj kropkę z rzeczywistością. Potem **Zapisz Kalibrację**.

Jeśli błąd wychodzi duży, zwykle któryś punkt był źle zaznaczony. Usuń go i zrób jeszcze raz.

✅ **Działa, gdy** kropka na planie chodzi tam, gdzie Ty, a odbicia zza ścian nie pojawiają się (to robi Maska).

### B7. Alert obecności

1. Na żywo → włącz **Tryb poza domem**.
2. Wyjdź z pola widzenia radaru na co najmniej 10 s, potem wejdź i pochodź.
3. Po kilku sekundach przyjdzie push **„Ktoś jest w pokoju”**. Stuknij go → **To ja**, a Tryb poza domem się wyłączy.

Jeśli zostaniesz w pokoju i nie odpowiesz, kolejny Alert przyjdzie po 5 min.

### B8. „Radar padł”

Odłącz zasilanie ESP na ponad 10 min.

✅ **Działa, gdy** przychodzi push „Radar padł”, a po ponownym podłączeniu chip wraca do **Radar online**.

### B9. Historia

Pochodź kilka minut, potem zajrzyj do **Historia → Nagrania**. Wybierz Nagranie i wciśnij ▶ (prędkości 1×/4×/16×). Zakładka **Mapa cieplna** pokazuje, gdzie bywasz najczęściej.

---

## Gdy coś nie działa

| Objaw | Co sprawdzić |
|---|---|
| `brak ramek` w trybie `f` | 5V (nie 3V3), GND, zamień TX/RX, numery pinów w `config.h` |
| W trybie `r` są bajty, ale nie ma ramek | baud 256000; w poprawnych ramkach widać `AA FF 03 00 … 55 CC` |
| `Wi-Fi: brak` | sieć 2,4 GHz, nazwa i hasło w `secrets.h` |
| `zegar: czeka na NTP` | sieć blokuje NTP (częste w uczelnianym Wi-Fi) → użyj hotspotu |
| `HTTP 401` w logu `n` | `RADAR_CODE` w `secrets.h` różni się od sekretu w Supabase |
| `HTTP -1` / `-100` | brak internetu albo zły `SUPABASE_URL` |
| Aplikacja: „Zły kod dostępu” | `ACCESS_CODE` w sekretach Supabase; po zmianie sekretu nic nie trzeba wdrażać ponownie |
| Podgląd: „błąd” | wynik testu A3; nazwa kanału przychodzi tylko wtedy, gdy ESP coś wykrywa (rusz się) |
| Brak pusha | token w `push_tokens`, sekret `FCM_SERVICE_ACCOUNT`, logi funkcji `device` w panelu (Edge Functions → Logs) |
| Kropka po złej stronie | powtórz Kalibrację (aplikacja sama wykrywa odwróconą oś X radaru) |
