#include "uplink.h"

#include <HTTPClient.h>
#include <WiFiClientSecure.h>

#include "secrets.h"

namespace {

struct Session {
  WiFiClientSecure client;
  HTTPClient http;
  bool ready = false;

  void init() {
    if (ready) return;
    // TODO(bezpieczeństwo): przypiąć certyfikat główny zamiast setInsecure() (docs/plan.md, sekcja 4).
    client.setInsecure();
    http.setReuse(true);
    http.setTimeout(4000);
    http.setConnectTimeout(4000);
    ready = true;
  }
};

Session fn;  // Edge Functions
Session rt;  // Realtime

HttpResult post(Session& s, const String& url, const char* body, size_t len, const char* hdrName,
                const char* hdrValue, String* response) {
  HttpResult r;
  uint32_t start = millis();
  s.init();
  if (!s.http.begin(s.client, url)) {
    r.code = -100;
    return r;
  }
  s.http.addHeader("Content-Type", "application/json");
  s.http.addHeader("apikey", SUPABASE_PUBLISHABLE_KEY);
  if (hdrName) s.http.addHeader(hdrName, hdrValue);
  r.code = s.http.POST((uint8_t*)body, len);
  if (response && r.code > 0) *response = s.http.getString();
  s.http.end();
  r.elapsedMs = millis() - start;
  return r;
}

}  // namespace

HttpResult uplinkDevice(const char* route, const char* json, size_t len, LiveInfo& live) {
  String url = String(SUPABASE_URL) + "/functions/v1/device/" + route;
  String response;
  HttpResult r = post(fn, url, json, len, "x-radar-code", RADAR_CODE, &response);
  if (r.code >= 200 && r.code < 300) parseLiveReply(response.c_str(), live);
  return r;
}

HttpResult uplinkBroadcast(const char* topic, const char* frameJson) {
  static char body[512];
  int n = snprintf(body, sizeof(body), "{\"messages\":[{\"topic\":\"%s\",\"event\":\"frame\",\"payload\":%s}]}",
                   topic, frameJson);
  if (n <= 0 || (size_t)n >= sizeof(body)) {
    HttpResult r;
    r.code = -101;
    return r;
  }
  String url = String(SUPABASE_URL) + "/realtime/v1/api/broadcast";
  return post(rt, url, body, (size_t)n, nullptr, nullptr, nullptr);
}
