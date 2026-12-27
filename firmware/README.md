# Firmware (ESP32-C6 + HLK-LD2450)

## Podłączenie

| Radar LD2450 | ESP32-C6 |
|---|---|
| 5V | 5V / VBUS (nie 3V3) |
| GND | GND |
| TX | GPIO 4 (`RADAR_RX_PIN`) |
| RX | GPIO 5 (`RADAR_TX_PIN`) |

Piny zmienisz w `pingu/config.h`, jeśli Twoja płytka nie wyprowadza GPIO 4/5.

Ustawienie radaru: pionowo, na krótszym boku, kabel z pinami do góry, anteny w stronę pokoju (inaczej radar nie widzi ruchu w bok).

## Arduino IDE 2 (Windows)

1. File → Preferences → Additional boards manager URLs:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. Boards Manager → zainstaluj **esp32** (Espressif Systems) w wersji 3.x.
3. Otwórz `firmware/pingu/pingu.ino`.
4. Tools → Board → **ESP32C6 Dev Module**, Tools → **USB CDC On Boot: Enabled**, wybierz port COM.
5. Upload. Jeśli wgrywanie nie startuje: przytrzymaj BOOT, naciśnij RESET, puść BOOT.
6. Przed kompilacją skopiuj `pingu/secrets.example.h` jako `pingu/secrets.h` i uzupełnij (Wi-Fi 2,4 GHz, Supabase, Kod radaru).
7. Serial Monitor, **115200**, wyślij literę:

| Komenda | Co pokazuje |
|---|---|
| `n` | log sieci: paczki, Sygnał życia, podgląd na żywo (domyślnie) |
| `i` | stan: Wi-Fi, zegar NTP, kolejka paczek, Sesja podglądu |
| `t` | Cele z każdej ramki |
| `s` | wygładzone próbki co 500 ms |
| `f` | ramki/s i odstęp między ramkami (zmierz go i wpisz do planu) |
| `r` | surowe bajty z radaru w hex |
| `q` | cisza |

Gdy w trybie `f` widzisz „brak ramek”: sprawdź 5V, GND i zamień przewody TX/RX. W trybie `r` poprawne ramki zaczynają się od `AA FF 03 00` i kończą `55 CC`.

## Testy logiki na komputerze

Parser, wygładzanie, składanie paczek i format JSON nie zależą od Arduino. Testy uruchamia GitHub Actions przy każdym pushu. Lokalnie (Linux/macOS albo WSL): `make -C firmware/test`.
