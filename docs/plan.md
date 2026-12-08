# Pingu: plan implementacji

Stan na 2026-12-08. Instrukcja uruchomienia: [uruchomienie.md](uruchomienie.md). Pojęcia pisane wielką literą (Plan, Obrys, Cel, Kalibracja...) są zdefiniowane w [CONTEXT.md](../CONTEXT.md). Decyzje architektoniczne: [docs/adr](adr/).

## 1. Architektura

```mermaid
flowchart LR
    subgraph Pokój
        R[HLK-LD2450] -- "UART 256000, ramka ~100 ms" --> E[ESP32-C6]
    end
    subgraph Supabase
        FD[Edge Function<br/>device]
        FA[Edge Function<br/>app]
        FC[Edge Function<br/>cron-check]
        DB[(Postgres)]
        RT[Realtime<br/>kanał publiczny]
        CRON[pg_cron]
    end
    E -- "paczki co 2,5 s gdy wykrywa<br/>Sygnał życia co 5 min<br/>(Kod radaru)" --> FD
    FD -- "odpowiedź: live topic/until" --> E
    E -- "ramki 4-5 Hz, REST broadcast<br/>tylko w trakcie Sesji podglądu" --> RT
    RT -- WebSocket --> A
    FD --> DB
    FA --> DB
    A[Aplikacja<br/>Android APK + WWW na GitHub Pages] -- "REST (Kod dostępu)" --> FA
    CRON -- "co 5 min" --> FC
    FC --> DB
    FD -- "Alert obecności" --> FCM[Firebase Cloud Messaging]
    FC -- "radar padł" --> FCM
    FCM --> A
```

**Dwie drogi danych** (ADR 0001):
- **Podgląd na żywo**: ESP → Realtime → aplikacja. Surowe współrzędne radaru, nic nie jest zapisywane. Aplikacja sama przelicza je na Plan.
- **Historia ruchu**: ESP → Edge Function `device` → baza. Edge Function przelicza pozycje na Plan, nakłada Maskę, dopisuje do Nagrania i sprawdza warunek Alertu obecności.

**Dostęp** (ADR 0002): włączone RLS bez polityk, wszystkie dane idą przez Edge Functions (klucz `service_role` tylko po stronie serwera). Aplikacja wysyła `x-access-code`, Radar wysyła `x-radar-code`. Klucz publishable jest w aplikacji i ESP wyłącznie do Realtime.

### Sesja podglądu (sekwencja)

```mermaid
sequenceDiagram
    participant A as Aplikacja
    participant F as Edge Function
    participant E as ESP32
    participant R as Realtime
    A->>F: POST /app/live/start (Kod dostępu)
    F-->>A: {topic: "live-8f3a…", until: +60 s}
    A->>R: subscribe(topic)
    E->>F: POST /device/batch (najbliższa paczka, ≤ 2,5 s)
    F-->>E: {live: {topic, until}}
    loop co ~220 ms, dopóki now < until i są Cele
        E->>R: POST /realtime/v1/api/broadcast (topic, frame)
        R-->>A: frame
    end
    loop co 30 s
        A->>F: POST /app/live/keepalive
    end
    Note over A,F: zamknięcie aplikacji → brak keepalive → sesja wygasa ≤ 60 s
```

## 2. Schemat bazy

Jednostki: surowe pozycje radaru w **mm** (tak, jak podaje LD2450), pozycje na Planie w **cm**, czas w UTC.

```sql
-- supabase/migrations/0001_init.sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table plans (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  -- {"outline":[{"x":0,"y":0,"w":320,"h":410,"rot":0}],
  --  "furniture":[{"id":"…","kind":"bed","label":"Łóżko","x":…,"y":…,"w":…,"h":…,"rot":90}]}
  layout      jsonb not null default '{"outline":[],"furniture":[]}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table calibrations (
  plan_id        uuid primary key references plans(id) on delete cascade,
  radar_x_cm     real not null,          -- położenie Radaru na Planie
  radar_y_cm     real not null,
  heading_deg    real not null,          -- obrót układu radaru względem Planu
  tx_cm          real not null,          -- przesunięcie (wynik dopasowania)
  ty_cm          real not null,
  theta_rad      real not null,          -- obrót (wynik dopasowania)
  rms_error_cm   real not null,
  points         jsonb not null,         -- Punkty kontrolne: [{plan:{x,y}, radar:{x,y}, residual_cm}]
  created_at     timestamptz not null default now()
);

create table settings (                  -- jeden wiersz
  id                     int primary key default 1 check (id = 1),
  active_plan_id         uuid references plans(id) on delete set null,
  away_mode              boolean not null default false,
  away_since             timestamptz,
  last_presence_alert_at timestamptz,
  last_offline_alert_at  timestamptz
);
insert into settings default values;

create table radar_status (              -- jeden wiersz
  id            int primary key default 1 check (id = 1),
  last_seen_at  timestamptz,             -- paczka lub Sygnał życia
  firmware      text,
  rssi_dbm      int,
  uptime_s      int
);
insert into radar_status default values;

create table live_sessions (
  topic       text primary key,           -- 'live-' + 32 losowe znaki
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table recordings (                -- Nagrania
  id          bigint generated always as identity primary key,
  plan_id     uuid references plans(id) on delete set null,
  started_at  timestamptz not null,
  ended_at    timestamptz not null,
  max_targets smallint not null default 1
);
create index on recordings (plan_id, started_at desc);

create table motion_batches (            -- Historia ruchu, jedna paczka = jeden wiersz
  id            bigint generated always as identity primary key,
  recording_id  bigint not null references recordings(id) on delete cascade,
  plan_id       uuid references plans(id) on delete set null,
  started_at    timestamptz not null,    -- czas pierwszej próbki (NTP na ESP)
  -- [[t_ms, [[raw_x_mm, raw_y_mm, speed_cm_s, plan_x_cm, plan_y_cm], ...]], ...]
  -- plan_x/plan_y = null, gdy brak Kalibracji; Duchy (poza Maską) odrzucone
  samples       jsonb not null,
  received_at   timestamptz not null default now()
);
create index on motion_batches (recording_id, started_at);
create index on motion_batches (plan_id, started_at);

create table push_tokens (
  token       text primary key,
  created_at  timestamptz not null default now()
);

create table alerts (
  id              bigint generated always as identity primary key,
  kind            text not null check (kind in ('presence','radar_offline')),
  created_at      timestamptz not null default now(),
  answered_at     timestamptz,
  answer          text check (answer in ('me','not_me'))
);

-- wszędzie RLS bez polityk: anon/publishable nic nie przeczyta
alter table plans enable row level security;
alter table calibrations enable row level security;
alter table settings enable row level security;
alter table radar_status enable row level security;
alter table live_sessions enable row level security;
alter table recordings enable row level security;
alter table motion_batches enable row level security;
alter table push_tokens enable row level security;
alter table alerts enable row level security;

-- retencja 60 dni + sprzątanie sesji
select cron.schedule('retention', '17 3 * * *', $$
  delete from recordings where ended_at < now() - interval '60 days';
  delete from live_sessions where expires_at < now() - interval '1 hour';
$$);
-- sprawdzanie Sygnału życia co 5 min (wywołuje cron-check przez pg_net z sekretem w nagłówku)
```

**Nagrania**: Edge Function `device` przy każdej paczce: jeśli ostatnie Nagranie ma `ended_at` późniejsze niż `started_at` paczki minus 30 s (i ten sam Plan), wydłuża je, w przeciwnym razie zakłada nowe.

**Szacunek rozmiaru**: około 50 B na próbkę z 1 Celem, 2 próbki/s, 6 h ruchu dziennie → około 2-3 MB/dzień → około 150-200 MB w 60 dni. Mieści się w 500 MB, ale do obserwacji (`select pg_total_relation_size('motion_batches')` na ekranie diagnostycznym).

## 3. API (Edge Functions)

Wszystkie odpowiedzi w JSON. Błędy: `401` przy złym kodzie, `400` przy złym payloadzie (walidacja `zod`). Kody porównywane w czasie stałym. Sekrety Supabase: `ACCESS_CODE`, `RADAR_CODE`, `CRON_SECRET`, `FCM_SERVICE_ACCOUNT` (JSON). `verify_jwt = false` dla wszystkich trzech funkcji, bo autoryzują same.

### `device` (nagłówek `x-radar-code`)

**`POST /device/batch`**: wysyłane co 2,5 s, gdy Radar coś wykrywa. Pierwsza paczka idzie po 1 s ciągłego wykrycia (3 próbki), żeby warunek Alertu dało się sprawdzić od razu.
```json
{
  "fw": "0.3.0", "rssi": -61, "uptime": 8312,
  "start": "2026-12-08T14:02:11.500Z",
  "dt": 500,
  "s": [[0,    [[-312, 1840, 12]]],
        [500,  [[-298, 1801, 9], [1210, 2950, 0]]],
        [1000, []]]
}
```
Kroki: walidacja → `radar_status` → wczytanie Aktywnego planu i jego Kalibracji → przeliczenie każdej próbki na Plan i odrzucenie Celów poza Maską → zapis do `motion_batches` i aktualizacja `recordings` → warunek Alertu obecności (patrz niżej) → odpowiedź.
```json
{ "server_time_ms": 1796738534010,
  "live": { "topic": "live-8f3a…", "until_ms": 1796738582000 } }
```
`live` ma wartość `null`, gdy nie ma ważnej Sesji podglądu.

**`POST /device/heartbeat`**: co 5 min zawsze, `{"fw","rssi","uptime"}`. Odpowiedź taka jak wyżej.

**Warunek Alertu obecności**: `away_mode = true` i w paczce jest ciąg ≥ 3 kolejnych próbek (≥ 1 s) z co najmniej jednym Celem w Masce, oraz `last_presence_alert_at` jest starszy niż 5 min (albo pusty) → push FCM, wpis w `alerts`, aktualizacja `last_presence_alert_at`. Plan bez Kalibracji: Maska nie działa, więc liczy się każdy Cel (jest ostrzeżenie w aplikacji).

### `app` (nagłówek `x-access-code`)

| Metoda i ścieżka | Opis |
|---|---|
| `GET /app/session` | sprawdzenie kodu + stan: `active_plan_id`, `away_mode`, `radar: {last_seen_at, online}` |
| `POST /app/live/start` | zwraca ważną lub nową Sesję podglądu `{topic, until}` |
| `POST /app/live/keepalive` | przedłuża `expires_at` o 60 s |
| `GET /app/plans` · `POST /app/plans` | lista / nowy Plan |
| `GET/PUT/DELETE /app/plans/:id` | Plan z `layout` i Kalibracją |
| `PUT /app/plans/:id/calibration` | zapis Kalibracji (liczonej w aplikacji) |
| `PATCH /app/settings` | `active_plan_id`, `away_mode` |
| `GET /app/recordings?plan_id&from&to` | lista Nagrań do osi czasu |
| `GET /app/recordings/:id/samples` | wszystkie próbki Nagrania (współrzędne Planu) do odtwarzacza |
| `GET /app/heatmap?plan_id&from&to&cell=20` | siatka zliczeń (funkcja SQL rozwijająca `samples`) |
| `POST /app/push-token` | rejestracja tokenu FCM |
| `POST /app/alerts/:id/answer` | `{"answer":"me"}` wyłącza Tryb poza domem |
| `GET /app/diagnostics` | ostatni Sygnał życia, rozmiar bazy, liczba wywołań |

### `cron-check` (nagłówek `x-cron-secret`, wywoływane przez pg_cron co 5 min)

Gdy `radar_status.last_seen_at` jest starszy niż 10 min (2 brakujące Sygnały życia) i od ostatniego powiadomienia o awarii nie przyszedł nowy sygnał → push „Radar padł”, wpis w `alerts`.

### Realtime: ramka na żywo

`POST https://<ref>.supabase.co/realtime/v1/api/broadcast`, nagłówek `apikey: <publishable>`.
```json
{ "messages": [{ "topic": "live-8f3a…", "event": "frame",
  "payload": { "t": 1796738534120, "c": [[-312, 1840, 12], [1210, 2950, 0]] } }] }
```
`t` to czas ESP w ms (NTP), `c` to Cele w mm i cm/s. Aplikacja liczy z `t` opóźnienie do ekranu diagnostycznego.

## 4. Firmware (`firmware/pingu/`)

Arduino IDE 2, pakiet esp32 3.x, płytka „ESP32C6 Dev Module”, „USB CDC On Boot: Enabled”. Biblioteki: ArduinoJson 7.

| Plik | Odpowiedzialność |
|---|---|
| `pingu.ino` | `setup()`/`loop()`, nieblokująca pętla stanów |
| `secrets.h` (w `.gitignore`, wzór `secrets.example.h`) | lista sieci Wi-Fi, `RADAR_CODE`, URL projektu, klucz publishable |
| `ld2450.h/.cpp` | własny parser: szukanie nagłówka `AA FF 03 00`, 3 × 8 bajtów Celów, stopka `55 CC`, dekodowanie znaku (bit 15), odrzucenie pustych slotów |
| `tracker.h/.cpp` | wygładzanie (średnia z 3 ramek na slot), stan „wykrywa / nie wykrywa”, próbki co 500 ms |
| `uplink.h/.cpp` | HTTPS do Edge Function: paczki co 2,5 s, Sygnał życia co 5 min, bufor w RAM do 5 min przy braku sieci, odczyt `live` z odpowiedzi |
| `live.h/.cpp` | broadcast ramek co ~220 ms przez utrzymane połączenie HTTPS, tylko gdy `now < live.until` |
| `net.h/.cpp` | `WiFiMulti` z listą sieci, NTP (`configTime`), ponowne łączenie |

Połączenie: 5V radaru → 5V/VBUS płytki, GND → GND, TX radaru → RX `Serial1`, RX radaru → TX `Serial1` (piny ustawione w `Serial1.begin(256000, SERIAL_8N1, RX, TX)`). TLS: na start `setInsecure()`, docelowo certyfikat główny Supabase w `setCACert()`.

## 5. Aplikacja (`app/`)

React + Vite + TypeScript, Ionic React (`@ionic/react-router`), Capacitor (Android). Biblioteki: `react-konva` (edytor Planu i widoki), `@tanstack/react-query` (API), `zustand` (stan lokalny), `@supabase/supabase-js` (tylko Realtime), `@capacitor/preferences` (kod i Plany offline), `@capacitor/push-notifications`, `vitest` (testy geometrii).

```
app/src/
  api/            klient REST z nagłówkiem x-access-code
  lib/geometry/   transformacja radar→Plan, dopasowanie Kalibracji (Kabsch 2D z wagą punktu Radaru), Maska (punkt w sumie prostokątów)
  lib/live/       subskrypcja Sesji podglądu, keepalive, wygładzanie i ślad 5 s
  features/
    access/       ekran Kodu dostępu
    live/         zakładka Na żywo
    history/      oś czasu Nagrań, odtwarzacz, mapa cieplna
    plans/        lista, edytor (pasek kształtów, Transformer, panel wymiarów), kreator Kalibracji
    settings/     kod, powiadomienia, diagnostyka
    alerts/       dialog „To ja / To nie ja” po stuknięciu w powiadomienie
```

Kalibracja liczona w aplikacji: punkty (radar→Plan) + położenie Radaru jako punkt o większej wadze → optymalny obrót i przesunięcie (SVD 2×2 albo wzór zamknięty z `atan2`), skala stała (mm→cm). Wynik: `theta`, `tx`, `ty`, błąd RMS i reszty dla każdego punktu. Ocena: < 15 cm dobra, 15-30 cm średnia, > 30 cm zła.

### Brief do Claude Design (przed implementacją frontu)

Ekrany i stany do zaprojektowania, dla motywu jasnego i ciemnego, na telefonie i na szerokim ekranie:
1. **Kod dostępu**: pole hasła, błąd „zły kod”.
2. **Na żywo**: Aktywny plan z Obrysem i Meblami, 0-3 kropki w różnych kolorach ze śladem, stożek pola widzenia Radaru, przełącznik Trybu poza domem, status Radaru (online / ostatni sygnał / padł). Stany: brak Aktywnego planu, Plan bez Kalibracji (surowe dane), brak połączenia.
3. **Historia**: wybór dnia, oś czasu z paskami Nagrań, odtwarzacz (▶/⏸, 1×/4×/16×, suwak), przełącznik mapy cieplnej z zakresem dat.
4. **Plany**: lista z oznaczeniem aktywnego. Edytor: pasek kształtów (prostokąt pokoju, łóżko, biurko, szafa, kanapa, stół, Radar), zaznaczony element z uchwytami, panel X/Y/szer./dł. w cm, cofnij/ponów.
5. **Kreator Kalibracji**: krok 1 ustaw Radar, krok 2 Punkty kontrolne z podpowiedzią „kołysz się” i paskiem zbierania 3 s, krok 3 wynik (błąd w cm, reszty na planie, Zapisz/Powtórz).
6. **Ustawienia**: kod, powiadomienia (uprawnienia), diagnostyka (FPS, opóźnienie, RSSI, rozmiar bazy, surowe Cele).
7. **Dialog Alertu**: „Ktoś jest w pokoju” → „To ja” / „To nie ja”.

## 6. Repozytorium

```
pingu/
  README.md
  CONTEXT.md                 słownik
  docs/
    plan.md                  ten dokument
    adr/                     decyzje
  firmware/pingu/            szkic Arduino
  supabase/
    config.toml
    migrations/0001_init.sql
    functions/
      _shared/               auth (kody), cors, fcm, geometry (ta sama transformacja co w app)
      device/
      app/
      cron-check/
  app/                       Vite + Ionic + Capacitor (android/ po `npx cap add android`)
  tools/                     skrypty pomocnicze (np. podgląd Serial, eksport do sprawozdania)
  .github/workflows/pages.yml  build app → kopia index.html jako 404.html → GitHub Pages
```

Zmienne buildu aplikacji (publiczne, w GitHub Actions jako `vars`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `base: '/pingu/'`.

## 7. Zadania w kolejności

**Etap 0: start**
- [ ] Projekt Supabase (region UE), Supabase CLI, sekrety `ACCESS_CODE` / `RADAR_CODE` / `CRON_SECRET` (długie, losowe).
- [ ] Szkielet repo (foldery, `.gitignore`, `secrets.example.h`).

**Etap 1: prototyp sprzętu**
- [ ] Arduino IDE: ESP32-C6 „blink” + Serial przez USB CDC.
- [ ] Podłączenie radaru, zrzut surowych bajtów, pomiar rzeczywistego odstępu ramek.
- [ ] Parser LD2450 + wydruk Celów (mm, cm/s), test chodzenia przed radarem.
- [ ] Wygładzanie i próbki co 500 ms.

**Etap 2: przesył**
- [ ] **Spike**: ręczny `curl` z kluczem publishable na REST broadcast do kanału publicznego + odbiór w przeglądarce (supabase-js). Potwierdza najważniejsze założenie.
- [ ] Migracja `0001_init.sql`.
- [ ] Edge Function `device`: batch + heartbeat, bez Kalibracji (zapis surowych pozycji).
- [ ] ESP: WiFiMulti, NTP, paczki co 2,5 s, Sygnał życia, bufor offline.
- [ ] ESP: broadcast na żywo, pomiar osiąganej częstotliwości (cel 4-5 Hz).

**Etap 3: aplikacja**
- [ ] Projekty w Claude Design według briefu (sekcja 5).
- [ ] Szkielet Vite + Ionic + Capacitor, routing, motyw, GitHub Actions → Pages, build APK.
- [ ] Edge Function `app` (session, live, plans, settings) + ekran Kodu dostępu.
- [ ] Zakładka Na żywo z surowymi danymi (tryb samego radaru).
- [ ] Edytor Planu (react-konva) + lista Planów + Aktywny plan + zapis offline.

**Etap 4: Kalibracja**
- [ ] `lib/geometry` z testami Vitest (znane obroty i przesunięcia, szum).
- [ ] Kreator Kalibracji + zapis + widok Na żywo w układzie Planu z Maską.
- [ ] Ta sama transformacja i Maska w `_shared/geometry` dla Edge Function.

**Etap 5: Historia**
- [ ] Nagrania w `device`, endpointy `recordings` + `heatmap`.
- [ ] Oś czasu, odtwarzacz z interpolacją, mapa cieplna.
- [ ] Retencja `pg_cron`.

**Etap 6: powiadomienia**
- [ ] Projekt Firebase, `google-services.json`, `@capacitor/push-notifications`, rejestracja tokenu.
- [ ] `_shared/fcm` (OAuth z konta serwisowego, FCM HTTP v1).
- [ ] Tryb poza domem, Alert obecności, dialog „To ja”.
- [ ] `cron-check` + pg_cron + pg_net, powiadomienie „Radar padł”.

**Etap 7: obudowa i testy**
- [ ] Obudowa (plastik, cienka ścianka przed radarem), test przed zamknięciem i po.
- [ ] Ekran diagnostyczny.
- [ ] Testy i metryki do sprawozdania (do ustalenia później).

**Opcjonalnie**: natywny przycisk „To ja” w powiadomieniu (Kotlin), WiFiManager, strefy, drugi radar.

## 8. Ryzyka

| Ryzyko | Skutek | Co robimy |
|---|---|---|
| REST broadcast z kluczem publishable na kanał publiczny nie działa tak, jak zakładamy | brak Podglądu na żywo bez Edge Function | spike na początku Etapu 2; plan B: broadcast przez Edge Function z mniejszą częstotliwością albo WebSocket na ESP |
| HTTPS z ESP32-C6 za wolne na 4-5 Hz (TLS, opóźnienia) | szarpana kropka | utrzymane połączenie keep-alive; plan B: WebSocket Realtime albo 2 Hz + interpolacja w aplikacji |
| Osoba nieruchoma znika | luki w Nagraniach, przerywany Alert | interpolacja i „przytrzymanie” ostatniej pozycji w aplikacji; opisane jako ograniczenie |
| Duchy (odbicia od ścian i metalu) | fałszywe Alerty | Maska z Kalibracji, próg ≥ 1 s, cooldown 5 min |
| Pole widzenia ±60° nie obejmuje całego pokoju | martwe strefy | stożek pola widzenia na Planie, radar w rogu pod kątem 45° |
| Limit 500 tys. wywołań Edge Functions | blokada w miesiącu | szacunek około 270 tys. przy 6 h ruchu dziennie; licznik na ekranie diagnostycznym |
| Rozmiar bazy przy retencji 60 dni | przekroczenie 500 MB | kompaktowy JSON, monitoring, w razie potrzeby krótsza retencja |
| Darmowy projekt Supabase może zostać wstrzymany przy braku aktywności | demo nie działa | Sygnał życia co 5 min utrzymuje ruch (do sprawdzenia w regulaminie); otworzyć panel przed demo |
| FCM z Deno (podpis JWT konta serwisowego) | brak powiadomień | gotowa biblioteka (`npm:google-auth-library` lub `jose`); test w Etapie 6 |
| Wi-Fi w sali | brak danych na demo | hotspot telefonu na liście sieci |
| Odgadnięcie Kodu dostępu | wyciek pozycji | długi losowy kod (≥ 24 znaki), porównanie w czasie stałym |
| Słaby zasilacz | restarty ESP | ładowarka ≥ 1 A, Sygnał życia z `uptime` pokaże restarty |
