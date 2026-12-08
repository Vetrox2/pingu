#include "protocol.h"

#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

namespace {

// Dopisywanie do bufora z wykrywaniem przepełnienia.
struct Writer {
  char* out;
  size_t cap;
  size_t len = 0;
  bool overflow = false;

  void add(const char* fmt, ...) {
    if (overflow) return;
    va_list args;
    va_start(args, fmt);
    int n = vsnprintf(out + len, cap - len, fmt, args);
    va_end(args);
    if (n < 0 || (size_t)n >= cap - len) {
      overflow = true;
      return;
    }
    len += (size_t)n;
  }
  size_t finish() { return overflow ? 0 : len; }
};

bool readUint64After(const char* body, const char* key, uint64_t& out) {
  const char* p = strstr(body, key);
  if (!p) return false;
  p += strlen(key);
  if (*p < '0' || *p > '9') return false;
  uint64_t v = 0;
  while (*p >= '0' && *p <= '9') v = v * 10 + (uint64_t)(*p++ - '0');
  out = v;
  return true;
}

bool safeTopicChar(char c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_';
}

}  // namespace

void formatIsoUtc(uint64_t epochMs, char* out, size_t cap) {
  time_t secs = (time_t)(epochMs / 1000);
  struct tm tmv;
  gmtime_r(&secs, &tmv);
  snprintf(out, cap, "%04d-%02d-%02dT%02d:%02d:%02d.%03uZ", tmv.tm_year + 1900, tmv.tm_mon + 1, tmv.tm_mday,
           tmv.tm_hour, tmv.tm_min, tmv.tm_sec, (unsigned)(epochMs % 1000));
}

size_t encodeBatch(const Batch& b, const char* fw, int rssi, uint32_t uptimeS, char* out, size_t cap) {
  char iso[32];
  formatIsoUtc(b.startMs, iso, sizeof(iso));
  Writer w{out, cap};
  w.add("{\"fw\":\"%s\",\"rssi\":%d,\"uptime\":%lu,\"start\":\"%s\",\"dt\":500,\"s\":[", fw, rssi,
        (unsigned long)uptimeS, iso);
  for (uint8_t i = 0; i < b.n; i++) {
    const Sample& s = b.s[i];
    w.add("%s[%u,[", i ? "," : "", (unsigned)s.tOffsetMs);
    for (uint8_t k = 0; k < s.count; k++) {
      w.add("%s[%d,%d,%d]", k ? "," : "", s.t[k].x, s.t[k].y, s.t[k].v);
    }
    w.add("]]");
  }
  w.add("]}");
  return w.finish();
}

size_t encodeLiveFrame(uint64_t epochMs, const Ld2450Frame& f, char* out, size_t cap) {
  Writer w{out, cap};
  w.add("{\"t\":%llu,\"c\":[", (unsigned long long)epochMs);
  bool first = true;
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = f.targets[i];
    if (!t.valid) continue;
    w.add("%s[%d,%d,%d]", first ? "" : ",", t.x_mm, t.y_mm, t.speed_cm_s);
    first = false;
  }
  w.add("]}");
  return w.finish();
}

bool parseLiveReply(const char* body, LiveInfo& out) {
  const char* live = strstr(body, "\"live\":");
  if (!live) return false;
  uint64_t serverTime = 0;
  if (readUint64After(body, "\"server_time_ms\":", serverTime)) out.serverTimeMs = serverTime;

  const char* v = live + strlen("\"live\":");
  if (strncmp(v, "null", 4) == 0) {
    out.active = false;
    return true;
  }

  const char* topicKey = strstr(v, "\"topic\":\"");
  if (!topicKey) return false;
  const char* p = topicKey + strlen("\"topic\":\"");
  char topic[sizeof(out.topic)];
  size_t n = 0;
  while (*p && *p != '"') {
    if (!safeTopicChar(*p) || n + 1 >= sizeof(topic)) return false;
    topic[n++] = *p++;
  }
  if (*p != '"' || n == 0) return false;
  topic[n] = 0;

  uint64_t until = 0;
  if (!readUint64After(v, "\"until_ms\":", until)) return false;

  memcpy(out.topic, topic, n + 1);
  out.untilMs = until;
  out.active = true;
  return true;
}
