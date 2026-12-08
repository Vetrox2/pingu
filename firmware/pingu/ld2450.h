// Parser ramek raportowych HLK-LD2450 (UART 256000 8N1).
// Bez zależności od Arduino, żeby dało się go testować na komputerze.
//
// Ramka (30 bajtów): AA FF 03 00 | 3 x Cel (8 bajtów) | 55 CC
// Cel: x (int16), y (int16), prędkość (int16), rozdzielczość (uint16), little-endian.
// x, y, prędkość: najwyższy bit 1 = wartość dodatnia, 0 = ujemna (moduł w bitach 0-14).
#pragma once
#include <stdint.h>

struct Ld2450Target {
  int16_t x_mm = 0;           // w poprzek, + w prawo patrząc od radaru
  int16_t y_mm = 0;           // odległość od radaru
  int16_t speed_cm_s = 0;     // + oddala się, - zbliża
  uint16_t resolution_mm = 0;
  bool valid = false;         // false = pusty slot
};

struct Ld2450Frame {
  Ld2450Target targets[3];
  uint8_t count = 0;          // liczba niepustych slotów
};

class Ld2450Parser {
 public:
  // Podaj kolejny bajt z UART. Zwraca true, gdy właśnie zakończono poprawną ramkę.
  bool feed(uint8_t byte);
  const Ld2450Frame& frame() const { return frame_; }
  uint32_t badFrames() const { return badFrames_; }

 private:
  static const uint8_t kFrameLen = 30;
  uint8_t buf_[kFrameLen] = {};
  uint8_t pos_ = 0;
  Ld2450Frame frame_;
  uint32_t badFrames_ = 0;
};
