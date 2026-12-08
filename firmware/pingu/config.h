// Ustawienia sprzętowe (nie są tajne). Sekrety są w secrets.h.
#pragma once

// Piny UART do radaru: RX ESP32 <- TX radaru, TX ESP32 -> RX radaru.
// Sprawdź na opisie swojej płytki ESP32-C6, czy te GPIO są wyprowadzone; jeśli nie, zmień.
#define RADAR_RX_PIN 4
#define RADAR_TX_PIN 5
#define RADAR_BAUD 256000

// Próbka do Historii ruchu co tyle ms.
#define SAMPLE_INTERVAL_MS 500
// Co ile ms drukować statystyki ramek w trybie 'f'.
#define STATS_INTERVAL_MS 2000
