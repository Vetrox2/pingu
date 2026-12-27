#include "ld2450.h"

namespace {

const uint8_t kHeader[4] = {0xAA, 0xFF, 0x03, 0x00};
const uint8_t kTail[2] = {0x55, 0xCC};

uint16_t readU16(const uint8_t* p) { return (uint16_t)(p[0] | (p[1] << 8)); }

// Najwyższy bit = znak (1 dodatnia, 0 ujemna), reszta = moduł.
int16_t readSigned(const uint8_t* p) {
  uint16_t raw = readU16(p);
  int16_t magnitude = (int16_t)(raw & 0x7FFF);
  return (raw & 0x8000) ? magnitude : (int16_t)-magnitude;
}

// Kod U2 (klony LD2450).
int16_t readTwos(const uint8_t* p) { return (int16_t)readU16(p); }

}  // namespace

bool Ld2450Parser::feed(uint8_t byte) {
  if (pos_ < 4) {
    if (byte == kHeader[pos_]) {
      buf_[pos_++] = byte;
    } else {
      pos_ = (byte == kHeader[0]) ? 1 : 0;
      if (pos_ == 1) buf_[0] = byte;
    }
    return false;
  }

  buf_[pos_++] = byte;
  if (pos_ < kFrameLen) return false;
  pos_ = 0;

  if (buf_[28] != kTail[0] || buf_[29] != kTail[1]) {
    badFrames_++;
    return false;
  }

  Ld2450Frame f;
  for (uint8_t i = 0; i < 3; i++) {
    const uint8_t* t = buf_ + 4 + i * 8;
    Ld2450Target& out = f.targets[i];
    bool empty = readU16(t) == 0 && readU16(t + 2) == 0 && readU16(t + 4) == 0 && readU16(t + 6) == 0;
    if (empty) continue;
    // y (odległość) jest zawsze dodatnie: w formacie z instrukcji ma ustawiony bit 15.
    // Bez niego płytka nadaje zwykłym kodem U2 i tak czytamy cały Cel.
    bool twos = (readU16(t + 2) & 0x8000) == 0;
    out.x_mm = twos ? readTwos(t) : readSigned(t);
    out.y_mm = twos ? readTwos(t + 2) : readSigned(t + 2);
    out.speed_cm_s = twos ? readTwos(t + 4) : readSigned(t + 4);
    out.resolution_mm = readU16(t + 6);
    out.valid = true;
    f.count++;
  }
  frame_ = f;
  return true;
}
