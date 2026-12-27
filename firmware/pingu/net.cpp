#include "net.h"

#include <WiFi.h>
#include <WiFiMulti.h>
#include <sys/time.h>
#include <time.h>

#include "secrets.h"

namespace {

struct WifiNetwork {
  const char* ssid;
  const char* pass;
};
const WifiNetwork kNetworks[] = WIFI_NETWORKS;

WiFiMulti multi;
uint32_t lastAttemptMs = 0;
bool attempted = false;
bool ntpStarted = false;

}  // namespace

void netBegin() {
  WiFi.mode(WIFI_STA);
  for (const WifiNetwork& n : kNetworks) multi.addAP(n.ssid, n.pass);
}

void netLoop() {
  if (WiFi.status() != WL_CONNECTED) {
    if (!attempted || millis() - lastAttemptMs >= 10000) {
      attempted = true;
      lastAttemptMs = millis();
      multi.run(5000);
    }
    return;
  }
  if (!ntpStarted) {
    configTime(0, 0, "pool.ntp.org", "time.google.com");
    ntpStarted = true;
  }
}

bool netConnected() { return WiFi.status() == WL_CONNECTED; }

bool clockValid() { return time(nullptr) > 1700000000; }

uint64_t epochMs() {
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  return (uint64_t)tv.tv_sec * 1000ULL + (uint64_t)(tv.tv_usec / 1000);
}

int netRssi() { return WiFi.RSSI(); }

const char* netSsid() {
  static String ssid;
  ssid = WiFi.SSID();
  return ssid.c_str();
}
