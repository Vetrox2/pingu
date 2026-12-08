// Pingu, Etap 1: radar HLK-LD2450 -> ESP32-C6, odczyt na Serial Monitor (115200).
//
// Arduino IDE 2: płytka "ESP32C6 Dev Module", Tools -> USB CDC On Boot: Enabled.
// Komendy w Serial Monitor (wyślij jedną literę):
//   t - Cele z każdej ramki (domyślnie)
//   s - wygładzone próbki co SAMPLE_INTERVAL_MS (tak, jak pójdą do Historii)
//   f - statystyki: ramki/s, odstęp między ramkami min/śr/max, błędne ramki
//   r - surowe bajty z UART w hex (do debugowania podłączenia)
//   q - cisza

#include "config.h"
#include "ld2450.h"
#include "smoother.h"

enum class Mode : char { Targets = 't', Samples = 's', Stats = 'f', Raw = 'r', Quiet = 'q' };

static Ld2450Parser parser;
static TargetSmoother smoother;
static Ld2450Frame latest;   // ostatnia wygładzona ramka
static Mode mode = Mode::Targets;

// statystyki ramek
static uint32_t lastFrameUs = 0;
static uint32_t gapMinUs = UINT32_MAX, gapMaxUs = 0;
static uint64_t gapSumUs = 0;
static uint32_t gapCount = 0, framesInWindow = 0;
static uint32_t lastStatsMs = 0, lastSampleMs = 0;
static uint32_t rawCol = 0;

static void printTargets(const char* prefix, const Ld2450Frame& f) {
  Serial.printf("%s%8lu ms  n=%u", prefix, (unsigned long)millis(), f.count);
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = f.targets[i];
    if (!t.valid) continue;
    Serial.printf("  [%u] x=%5d y=%5d mm v=%4d cm/s", i, t.x_mm, t.y_mm, t.speed_cm_s);
  }
  Serial.println();
}

static void onFrame(const Ld2450Frame& raw) {
  uint32_t now = micros();
  if (lastFrameUs != 0) {
    uint32_t gap = now - lastFrameUs;
    if (gap < gapMinUs) gapMinUs = gap;
    if (gap > gapMaxUs) gapMaxUs = gap;
    gapSumUs += gap;
    gapCount++;
  }
  lastFrameUs = now;
  framesInWindow++;

  latest = smoother.update(raw);
  if (mode == Mode::Targets) printTargets("", raw);
}

static void printStats() {
  float seconds = STATS_INTERVAL_MS / 1000.0f;
  if (gapCount == 0) {
    Serial.printf("brak ramek (sprawdź zasilanie 5V i zamianę TX/RX), błędne: %lu\n",
                  (unsigned long)parser.badFrames());
  } else {
    Serial.printf("%.1f ramek/s  odstęp min/śr/max = %.1f / %.1f / %.1f ms  błędne: %lu\n",
                  framesInWindow / seconds, gapMinUs / 1000.0f,
                  (float)gapSumUs / gapCount / 1000.0f, gapMaxUs / 1000.0f,
                  (unsigned long)parser.badFrames());
  }
  gapMinUs = UINT32_MAX; gapMaxUs = 0; gapSumUs = 0; gapCount = 0; framesInWindow = 0;
}

static void handleCommand() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    switch (c) {
      case 't': case 's': case 'f': case 'r': case 'q':
        mode = (Mode)c;
        rawCol = 0;
        Serial.printf("\n== tryb '%c' ==\n", c);
        break;
      default: break;
    }
  }
}

void setup() {
  Serial.begin(115200);
  uint32_t start = millis();
  while (!Serial && millis() - start < 3000) delay(10);  // czekaj na USB CDC
  Serial1.begin(RADAR_BAUD, SERIAL_8N1, RADAR_RX_PIN, RADAR_TX_PIN);
  Serial.println("\nPingu, Etap 1. Komendy: t s f r q");
}

void loop() {
  handleCommand();

  while (Serial1.available()) {
    uint8_t b = (uint8_t)Serial1.read();
    if (mode == Mode::Raw) {
      Serial.printf("%02X ", b);
      if (++rawCol % 30 == 0) Serial.println();
    }
    if (parser.feed(b)) onFrame(parser.frame());
  }

  uint32_t nowMs = millis();
  if (nowMs - lastSampleMs >= SAMPLE_INTERVAL_MS) {
    lastSampleMs = nowMs;
    if (mode == Mode::Samples) printTargets("próbka ", latest);
  }
  if (nowMs - lastStatsMs >= STATS_INTERVAL_MS) {
    lastStatsMs = nowMs;
    if (mode == Mode::Stats) printStats();
    else { gapMinUs = UINT32_MAX; gapMaxUs = 0; gapSumUs = 0; gapCount = 0; framesInWindow = 0; }
  }
}
