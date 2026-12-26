# Pingu: funkcjonalności aplikacji

Brief do projektów w Claude Design i lista kontrolna przy przerabianiu wyglądu. Pojęcia z [CONTEXT.md](../CONTEXT.md). Platformy: Android (APK, Capacitor) i przeglądarka (GitHub Pages), jeden kod. Tryb jasny i ciemny zgodny z systemem.

## 0. Wejście
- **Ekran Kodu dostępu**: jedno pole hasła, przycisk „Wejdź”, błąd „Zły kod dostępu”, brak połączenia. Kod zapamiętany na zawsze (telefon) albo w menedżerze haseł (przeglądarka).
- **Ekran startowy** (splash) z ikoną pingwina.

## 1. Na żywo (ekran główny)
- **Plan pokoju** Aktywnego planu: Obrys, Meble z nazwami, Radar z kierunkiem i stożkiem pola widzenia (±60°, 6 m).
- **Kropki osób**: 0-3 jednocześnie, każda w innym kolorze, płynny ruch, **ślad ostatnich ~5 s**.
- **Status radaru**: online / offline, „ostatni sygnał X min temu”.
- **Tryb poza domem**: duży przełącznik + „od kiedy”.
- **Baner Alertu obecności** (gdy nierozstrzygnięty): „Ktoś jest w pokoju (2 min temu). Czy to Ty?” → „To ja” / „To nie ja”.
- **Pasek informacji**: stan podglądu (na żywo / łączenie / wstrzymany / błąd), opóźnienie w ms, liczba osób.
- Stany: brak Aktywnego planu (surowy widok radaru), Plan bez Kalibracji (ostrzeżenie + „Kalibruj”), brak internetu (baner), radar offline.

## 2. Historia
- **Wybór planu** i **dnia**.
- **Lista / oś czasu Nagrań** tego dnia: godzina od–do, długość, maks. liczba osób.
- **Odtwarzacz Nagrania**: plan z kropkami, ▶/⏸, prędkość 1×/4×/16×, suwak czasu, aktualna godzina.
- **Mapa cieplna**: zakres 24 h / 7 dni / 30 dni, kratki 20 × 20 cm na planie, legenda.
- Stany: brak Nagrań, Nagranie bez Kalibracji (brak pozycji na planie), ładowanie.

## 3. Plany
- **Lista Planów**: nazwa, liczba mebli, data zmiany, oznaczenie **Aktywnego** (gwiazdka), usuwanie (przesunięcie), „+ Nowy plan”.
- **Edytor Planu**:
  - pasek gotowych elementów: Pokój (prostokąt Obrysu), Łóżko, Biurko, Szafa, Kanapa, Stół, Krzesło,
  - zaznaczony element: uchwyty zmiany rozmiaru, obrót o 90°, usuń,
  - panel wymiarów: X, Y, szerokość, długość w cm (+ nazwa mebla),
  - siatka 5 cm z przyciąganiem, cofnij / ponów, dopasuj widok,
  - nazwa planu, zapis, przejście do Kalibracji, informacja o niezapisanych zmianach.
- **Kreator Kalibracji** (3 kroki):
  1. Radar: stuknięcie miejsca radaru na planie, kierunek (−90° / +90°, suwak),
  2. Punkty kontrolne: „stań tu i stuknij”, pasek zbierania 3 s, podpowiedź „kołysz się”, lista punktów z odchyłką, usuń punkt, licznik widzianych Celów,
  3. Wynik: błąd w cm + ocena (dobra / średnia / zła), podgląd kropek na żywo, „Zapisz Kalibrację”, „Dodaj punkt”.

## 4. Ustawienia
- **Powiadomienia**: stan zgody, „Włącz” / „Zarejestruj ponownie”, podpowiedź o ustawieniach Androida.
- **Radar**: ostatni sygnał, firmware, siła Wi-Fi (dBm), czas pracy.
- **Baza danych**: rozmiar całości i Historii (limit 500 MB), liczba Nagrań i paczek.
- **Ostatnie alerty**: rodzaj (obecność / radar padł), data, odpowiedź.
- **Aplikacja**: wersja, „Zapomnij Kod dostępu”.

## 5. Powiadomienia i dialogi systemowe
- **Push „Ktoś jest w pokoju”** (Tryb poza domem, co 5 min, gdy wykrycie trwa) → po stuknięciu dialog „To ja / To nie ja”.
- **Push „Radar padł”** (brak sygnału 10 min).
- **Komunikat aktualizacji**: „Pobrano wersję X” → „Teraz” / „Później”.
- Prośba o zgodę na powiadomienia po pierwszym zalogowaniu.

## 6. Nawigacja
Dolny pasek zakładek: **Na żywo · Historia · Plany · Ustawienia**. Edytor i Kalibracja jako ekrany podrzędne Planów (strzałka wstecz). Na szerokim ekranie (przeglądarka) ten sam układ, plan może zajmować więcej miejsca.

## Elementy wspólne do zaprojektowania
- Rysunek planu: styl ścian, mebli, siatki, radaru i stożka, kropek i śladów, mapy cieplnej, punktów kalibracyjnych.
- Karty / banery stanów (ostrzeżenie, alert, offline), chipy statusu, przełącznik, segmenty, pasek elementów edytora, panel liczbowy.
- Marka: pingwin z falą radaru, motto „Pingu cię pinguje, gdy ktoś włamuje się do twojego pokoju.”
