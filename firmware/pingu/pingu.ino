// Pingu: radar HLK-LD2450 -> ESP32-C6 -> Supabase.
//
// Arduino IDE 2: płytka "ESP32C6 Dev Module", Tools -> USB CDC On Boot: Enabled.
// Przed kompilacją skopiuj secrets.example.h jako secrets.h i uzupełnij.
//
// Serial Monitor (115200), komendy (jedna litera):
//   n - log sieci: paczki, Sygnał życia, podgląd na żywo (domyślnie)
//   t - Cele z każdej ramki
//   s - wygładzone próbki co 500 ms
//   f - statystyki ramek: ramki/s, odstęp min/śr/max, błędne ramki
//   r - surowe bajty z UART w hex
//   i - stan: Wi-Fi, zegar, kolejka paczek, Sesja podglądu
//   q - cisza

#include "batcher.h"
#include "config.h"
#include "ld2450.h"
#include "net.h"
#include "protocol.h"
#include "smoother.h"
#include "uplink.h"

#define FW_VERSION "0.5.0"

enum class Mode : char { Net = 'n', Targets = 't', Samples = 's', Stats = 'f', Raw = 'r', Quiet = 'q' };

static Ld2450Parser parser;
static TargetSmoother smoother;
static Batcher batcher;
static LiveInfo live;
static Ld2450Frame latest;        // ostatnia wygładzona ramka
static uint32_t latestAtMs = 0;   // kiedy przyszła
static Mode mode = Mode::Net;

// statystyki ramek
static uint32_t lastFrameUs = 0, gapMinUs = UINT32_MAX, gapMaxUs = 0, gapCount = 0, framesInWindow = 0;
static uint64_t gapSumUs = 0;
static uint32_t lastStatsMs = 0, lastSampleMs = 0, rawCol = 0;

// sieć
static uint32_t nextBatchTryMs = 0, lastLiveMs = 0, lastContactMs = 0;
static bool everContacted = false;
static char jsonBuf[1600];

#define NETLOG(...) \
  do { if (mode == Mode::Net) Serial.printf(__VA_ARGS__); } while (0)

static Ld2450Frame freshFrame() {
  // ramka starsza niż 500 ms = radar milczy, traktujemy jak brak Celów
  return (millis() - latestAtMs < 500) ? latest : Ld2450Frame();
}

static void printTargets(const char* prefix, const Ld2450Frame& f) {
  Serial.printf("%s%8lu ms  n=%u", prefix, (unsigned long)millis(), f.count);
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = f.targets[i];
    if (!t.valid) continue;
    Serial.printf("  [%u] x=%5d y=%5d mm v=%4d cm/s", i, t.x_mm, t.y_mm, t.speed_cm_s);
  }
  Serial.println();
}

static void resetStats() {
  gapMinUs = UINT32_MAX; gapMaxUs = 0; gapSumUs = 0; gapCount = 0; framesInWindow = 0;
}

static void printStats() {
  if (gapCount == 0) {
    Serial.printf("brak ramek (sprawdź zasilanie 5V i zamianę TX/RX), błędne: %lu\n",
                  (unsigned long)parser.badFrames());
    return;
  }
  Serial.printf("%.1f ramek/s  odstęp min/śr/max = %.1f / %.1f / %.1f ms  błędne: %lu\n",
                framesInWindow / (STATS_INTERVAL_MS / 1000.0f), gapMinUs / 1000.0f,
                (float)gapSumUs / gapCount / 1000.0f, gapMaxUs / 1000.0f, (unsigned long)parser.badFrames());
}

static void printInfo() {
  Serial.printf("fw %s | Wi-Fi: %s %s RSSI %d | zegar: %s | kolejka: %u (odrzucone %lu) | wykrywa: %s\n",
                FW_VERSION, netConnected() ? "OK" : "brak", netConnected() ? netSsid() : "",
                netConnected() ? netRssi() : 0, clockValid() ? "NTP OK" : "czeka na NTP",
                (unsigned)batcher.queued(), (unsigned long)batcher.dropped(), batcher.active() ? "tak" : "nie");
  if (live.active) {
    long left = (long)((int64_t)live.untilMs - (int64_t)epochMs()) / 1000;
    Serial.printf("Sesja podglądu: %s, zostało %ld s\n", live.topic, left);
  } else {
    Serial.println("Sesja podglądu: brak");
  }
}

static void handleCommand() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == 'i') { printInfo(); continue; }
    if (c == 'n' || c == 't' || c == 's' || c == 'f' || c == 'r' || c == 'q') {
      mode = (Mode)c;
      rawCol = 0;
      Serial.printf("\n== tryb '%c' ==\n", c);
    }
  }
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
  latestAtMs = millis();
  if (mode == Mode::Targets) printTargets("", raw);
}

static void readRadar() {
  while (Serial1.available()) {
    uint8_t b = (uint8_t)Serial1.read();
    if (mode == Mode::Raw) {
      Serial.printf("%02X ", b);
      if (++rawCol % 30 == 0) Serial.println();
    }
    if (parser.feed(b)) onFrame(parser.frame());
  }
}

static bool ok2xx(int code) { return code >= 200 && code < 300; }

// Jedna operacja sieciowa na obrót pętli: paczka > ramka na żywo > Sygnał życia.
static void networkStep() {
  uint32_t now = millis();

  if (batcher.queued() > 0 && (int32_t)(now - nextBatchTryMs) >= 0) {
    size_t len = encodeBatch(batcher.front(), FW_VERSION, netRssi(), millis() / 1000, jsonBuf, sizeof(jsonBuf));
    if (len == 0) { batcher.pop(); return; }
    HttpResult r = uplinkDevice("batch", jsonBuf, len, live);
    NETLOG("paczka %u próbek -> HTTP %d (%lu ms), w kolejce %u\n", batcher.front().n, r.code,
           (unsigned long)r.elapsedMs, (unsigned)batcher.queued() - (ok2xx(r.code) || r.code == 400 ? 1 : 0));
    if (ok2xx(r.code)) {
      batcher.pop();
      lastContactMs = now;
      everContacted = true;
    } else if (r.code == 400) {
      batcher.pop();  // serwer odrzucił format: ponawianie nic nie da
    } else {
      nextBatchTryMs = now + 5000;
    }
    return;
  }

  if (live.active && epochMs() < live.untilMs) {
    Ld2450Frame f = freshFrame();
    uint32_t interval = f.count > 0 ? LIVE_INTERVAL_MS : LIVE_IDLE_INTERVAL_MS;
    if (now - lastLiveMs >= interval) {
      lastLiveMs = now;
      if (encodeLiveFrame(epochMs(), f, jsonBuf, sizeof(jsonBuf)) > 0) {
        HttpResult r = uplinkBroadcast(live.topic, jsonBuf);
        if (!ok2xx(r.code)) NETLOG("na żywo -> HTTP %d (%lu ms)\n", r.code, (unsigned long)r.elapsedMs);
      }
      return;
    }
  } else if (live.active) {
    live.active = false;
    NETLOG("Sesja podglądu wygasła\n");
  }

  if (!everContacted || now - lastContactMs >= HEARTBEAT_INTERVAL_MS) {
    int n = snprintf(jsonBuf, sizeof(jsonBuf), "{\"fw\":\"%s\",\"rssi\":%d,\"uptime\":%lu}", FW_VERSION, netRssi(),
                     (unsigned long)(millis() / 1000));
    HttpResult r = uplinkDevice("heartbeat", jsonBuf, (size_t)n, live);
    NETLOG("Sygnał życia -> HTTP %d (%lu ms)%s\n", r.code, (unsigned long)r.elapsedMs,
           live.active ? ", Sesja podglądu aktywna" : "");
    if (ok2xx(r.code)) {
      lastContactMs = now;
      everContacted = true;
    } else {
      lastContactMs = now - HEARTBEAT_INTERVAL_MS + 30000;  // ponów za 30 s
      everContacted = true;
    }
  }
}

// Tryb wielu celów (do 3 osób). Moduł mógł przyjść ustawiony na jeden cel.
// Ramki komend LD2450: FD FC FB FA | długość | komenda | wartość | 04 03 02 01. Odpowiedzi parser pomija.
void radarMultiTarget() {
  const uint8_t enableCfg[] = {0xFD, 0xFC, 0xFB, 0xFA, 0x04, 0x00, 0xFF, 0x00, 0x01, 0x00, 0x04, 0x03, 0x02, 0x01};
  const uint8_t multi[]     = {0xFD, 0xFC, 0xFB, 0xFA, 0x02, 0x00, 0x90, 0x00, 0x04, 0x03, 0x02, 0x01};
  const uint8_t endCfg[]    = {0xFD, 0xFC, 0xFB, 0xFA, 0x02, 0x00, 0xFE, 0x00, 0x04, 0x03, 0x02, 0x01};
  Serial1.write(enableCfg, sizeof(enableCfg));
  delay(100);
  Serial1.write(multi, sizeof(multi));
  delay(100);
  Serial1.write(endCfg, sizeof(endCfg));
  delay(100);
  while (Serial1.available()) Serial1.read();  // wyrzuć potwierdzenia
}

void setup() {
  Serial.begin(115200);
  uint32_t start = millis();
  while (!Serial && millis() - start < 3000) delay(10);  // czekaj na USB CDC
  Serial1.setRxBufferSize(4096);  // zapas na czas blokujących żądań HTTPS
  Serial1.begin(RADAR_BAUD, SERIAL_8N1, RADAR_RX_PIN, RADAR_TX_PIN);
  delay(300);  // radar startuje chwilę po zasileniu
  radarMultiTarget();
  netBegin();
  Serial.printf("\nPingu %s. Komendy: n t s f r i q\n", FW_VERSION);
}

void loop() {
  handleCommand();
  readRadar();

  uint32_t nowMs = millis();
  if (nowMs - lastSampleMs >= SAMPLE_INTERVAL_MS) {
    lastSampleMs = nowMs;
    Ld2450Frame f = freshFrame();
    if (clockValid()) batcher.addSample(epochMs(), f);
    if (mode == Mode::Samples) printTargets("próbka ", f);
  }
  if (nowMs - lastStatsMs >= STATS_INTERVAL_MS) {
    lastStatsMs = nowMs;
    if (mode == Mode::Stats) printStats();
    resetStats();
  }

  netLoop();
  if (netConnected() && clockValid()) networkStep();
}
