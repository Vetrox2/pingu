#include "check.h"
#include "protocol.h"

#include <cstring>
#include <string>

TEST(formats_iso_time_with_millis) {
  char buf[32];
  formatIsoUtc(1796738534120ULL, buf, sizeof(buf));
  CHECK(std::string(buf) == "2026-12-08T14:02:14.120Z");
}

TEST(encodes_batch_payload) {
  Batch b;
  b.startMs = 1796738534000ULL;
  b.n = 2;
  b.s[0].tOffsetMs = 0;
  b.s[0].count = 1;
  b.s[0].t[0] = {-312, 1840, 12};
  b.s[1].tOffsetMs = 500;
  b.s[1].count = 0;
  char buf[512];
  size_t n = encodeBatch(b, "0.2.0", -61, 8312, buf, sizeof(buf));
  CHECK(n > 0);
  CHECK(std::string(buf) ==
        "{\"fw\":\"0.2.0\",\"rssi\":-61,\"uptime\":8312,\"start\":\"2026-12-08T14:02:14.000Z\","
        "\"dt\":500,\"s\":[[0,[[-312,1840,12]]],[500,[]]]}");
}

TEST(encode_batch_reports_overflow) {
  Batch b;
  b.n = 1;
  char tiny[16];
  CHECK_EQ(encodeBatch(b, "0.2.0", 0, 0, tiny, sizeof(tiny)), 0u);
}

TEST(encodes_live_frame) {
  Ld2450Frame f;
  f.targets[1].x_mm = 10;
  f.targets[1].y_mm = 2000;
  f.targets[1].speed_cm_s = -3;
  f.targets[1].valid = true;
  f.count = 1;
  char buf[128];
  encodeLiveFrame(1796738534120ULL, f, buf, sizeof(buf));
  CHECK(std::string(buf) == "{\"t\":1796738534120,\"c\":[[10,2000,-3]]}");
}

TEST(parses_live_reply_with_session) {
  LiveInfo li;
  CHECK(parseLiveReply(
      "{\"server_time_ms\":1796738534000,\"live\":{\"topic\":\"live-ab12\",\"until_ms\":1796738594000}}", li));
  CHECK(li.active);
  CHECK(std::string(li.topic) == "live-ab12");
  CHECK(li.untilMs == 1796738594000ULL);
  CHECK(li.serverTimeMs == 1796738534000ULL);
}

TEST(parses_live_reply_without_session) {
  LiveInfo li;
  li.active = true;
  CHECK(parseLiveReply("{\"server_time_ms\":1,\"live\":null}", li));
  CHECK(!li.active);
}

TEST(rejects_garbage_reply) {
  LiveInfo li;
  CHECK(!parseLiveReply("<html>502</html>", li));
}

TEST(rejects_topic_with_unsafe_characters) {
  LiveInfo li;
  CHECK(!parseLiveReply("{\"live\":{\"topic\":\"../x\",\"until_ms\":5}}", li));
}
