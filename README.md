<div align="center">

```
          ((( ping )))
              \|/
       .-"""-. |
      /  o o  \|
     |   \_/   |      ┌─────────────┐
     |  /   \  |      │  ·      ·   │
      \ \___/ /       │     ●       │
   ___/'-----'\___    │   ·    ·    │
  (___)       (___)   └─────────────┘
       \_/ \_/          twój pokój
```

# Pingu

**Pingu cię pinguje, gdy ktoś włamuje się do twojego pokoju.**

Radar mmWave + ESP32, który widzi, gdzie chodzą ludzie w pokoju — bez kamery, bez telefonu, bez znaczników.

</div>

---

## Co to robi

- **Podgląd na żywo**: kropki (do 3 osób) poruszają się po planie twojego pokoju w aplikacji.
- **Plany pomieszczeń**: składasz pokój z gotowych kształtów i mebli, wpisujesz wymiary w cm.
- **Kalibracja**: stajesz w 2-3 punktach, zaznaczasz je na planie i Pingu wie, gdzie stoi radar i w którą stronę patrzy. Pokazuje błąd dopasowania w cm i odcina „duchy” zza ścian.
- **Tryb poza domem**: wychodzisz, włączasz tryb, a jeśli radar kogoś wykryje, dostajesz powiadomienie push. Odpowiadasz „To ja” albo... dzwonisz po pomoc.
- **Historia ruchu**: każde wejście do pokoju zapisuje się jako Nagranie, które odtwarzasz jak animację (1×/4×/16×). Do tego mapa cieplna.
- **Radar padł?** Pingu daje znać, gdy przestanie dostawać sygnał życia.

## Dlaczego radar, a nie kamera

Radar 24 GHz nie robi zdjęć. Widzi tylko punkty (X, Y, prędkość), więc nikt nie zobaczy, co robisz w pokoju — nawet jeśli dane wyciekną. Działa po ciemku i przez cienkie tkaniny czy plastikową obudowę.

## Jak to działa

```mermaid
flowchart LR
    R[HLK-LD2450<br/>radar 24 GHz] -- UART 256000 --> E[ESP32-C6]
    E -- paczki co 2,5 s<br/>+ sygnał życia --> F[Supabase<br/>Edge Function]
    F --> DB[(Postgres<br/>historia, plany)]
    F -- push --> P[FCM]
    E -- ramki na żywo 4-5 Hz --> RT[Supabase<br/>Realtime]
    RT -- WebSocket --> A[Aplikacja<br/>Android + WWW]
    A -- Kod dostępu --> F
    P --> A
```

## Sprzęt

| Część | Model |
|---|---|
| Radar | HLK-LD2450 (24 GHz FMCW, do 3 celów, ~6 m, ±60°) |
| Mikrokontroler | ESP32-C6 Mini (Wi-Fi 6, USB-C) |
| Zasilanie | ładowarka USB 5 V, min. 1 A |

## Stack

- **Firmware**: Arduino IDE 2 (pakiet esp32 3.x), własny parser ramek LD2450
- **Backend**: Supabase (Edge Functions, Postgres, Realtime), bez własnego serwera
- **Aplikacja**: React + Vite + Ionic + Capacitor: Android (APK) i WWW (GitHub Pages)

## Struktura repo

```
firmware/   szkic Arduino dla ESP32-C6
app/        aplikacja React + Ionic + Capacitor
supabase/   migracje SQL i Edge Functions
tools/      test kanału Realtime, generator sekretów
docs/       instrukcja, plan, decyzje (adr/)
```

## Status

🚧 Projekt na zajęcia z IoT (studia magisterskie). Kod gotowy do pierwszego uruchomienia na sprzęcie.

**Jak uruchomić:** [docs/uruchomienie.md](docs/uruchomienie.md)

## Skróty (z głównego folderu repo)

| Polecenie | Co robi |
|---|---|
| `npm run dev` | aplikacja lokalnie na http://localhost:5173 |
| `npm run web` | buduje i publikuje stronę na GitHub Pages (gałąź `gh-pages`) |
| `npm run apk` | buduje APK do `app/apk/` |
| `npm run update` | nowa wersja interfejsu jako Release; telefony pobiorą ją same w tle |
| `npm run release` | to samo + nowe APK (gdy zmieniła się część natywna, np. wtyczki) |
| `npm run deploy` | `web` + `update` naraz |
| `npm run functions` | wdraża Edge Functions |
| `npm run db:push` | wgrywa nowe migracje bazy |
| `npm run secrets:set` | wgrywa sekrety z `supabase/.env` |
| `npm run test:alert` | test pusha bez radaru: włącza Tryb poza domem i udaje wejście do pokoju |

## Dokumentacja

- [Instrukcja uruchomienia](docs/uruchomienie.md)
- [Plan implementacji](docs/plan.md)
- [Słownik pojęć](CONTEXT.md)
- [Decyzje architektoniczne](docs/adr/)
